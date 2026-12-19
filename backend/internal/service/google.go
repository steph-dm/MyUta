package service

import (
	"context"
	"crypto/subtle"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/uptrace/bun"
	"golang.org/x/oauth2"

	"github.com/steph-dm/MyUta/backend/internal/auth"
	"github.com/steph-dm/MyUta/backend/internal/ratelimit"
	"github.com/steph-dm/MyUta/backend/internal/reqctx"
	"github.com/steph-dm/MyUta/backend/internal/storage"
	"github.com/steph-dm/MyUta/backend/internal/validator"
)

const (
	issuer       = "https://accounts.google.com"
	googlePath   = "/api/auth/google"
	callbackPath = googlePath + "/callback"
	stateCookie  = "myuta_google"
)

var errDenied = errors.New("authentication failed")

type googleFlow struct {
	account  *AccountService
	db       *bun.DB
	client   *http.Client
	mu       sync.Mutex
	verifier *oidc.IDTokenVerifier
}

func (s *AccountService) GoogleRoutes(mux *http.ServeMux, db *bun.DB, api, session func(http.Handler) http.Handler) {
	g := &googleFlow{account: s, db: db, client: &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
	mux.Handle("POST "+googlePath, api(http.HandlerFunc(g.action)))
	mux.Handle("GET "+callbackPath, session(http.HandlerFunc(g.callback)))
}
func (g *googleFlow) config() oauth2.Config {
	c := g.account.d.Config
	return oauth2.Config{ClientID: c.GoogleID, ClientSecret: c.GoogleSecret, RedirectURL: c.FrontendURL + callbackPath, Scopes: []string{"openid", "email"}, Endpoint: oauth2.Endpoint{ //nolint:gosec // G101 flags the public token endpoint, credentials come from config.
		AuthURL:   issuer + "/o/oauth2/v2/auth",
		TokenURL:  "https://oauth2.googleapis.com/token",
		AuthStyle: oauth2.AuthStyleInParams,
	}}
}

// Discovery is lazy so an outage cannot block password login or startup.
func (g *googleFlow) keyVerifier(ctx context.Context) (*oidc.IDTokenVerifier, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.verifier == nil {
		p, err := oidc.NewProvider(ctx, issuer)
		if err != nil {
			return nil, errDenied
		}
		g.verifier = p.Verifier(&oidc.Config{ClientID: g.config().ClientID, SupportedSigningAlgs: []string{"RS256"}})
	}
	return g.verifier, nil
}

type googleIdentity struct {
	Email    string `json:"email"`
	Verified bool   `json:"email_verified"`
	Party    string `json:"azp"`
	Subject  string `json:"sub"`
}

func (g *googleFlow) verify(ctx context.Context, code, verifier, nonce string) (googleIdentity, error) {
	var user googleIdentity
	ctx = oidc.ClientContext(ctx, g.client)
	cfg := g.config()
	token, err := cfg.Exchange(ctx, code, oauth2.VerifierOption(verifier))
	if err != nil {
		return user, errDenied
	}
	raw, _ := token.Extra("id_token").(string)
	keys, err := g.keyVerifier(ctx)
	if err != nil {
		return user, err
	}
	id, err := keys.Verify(ctx, raw)
	if err != nil || (id.Issuer != issuer && id.Issuer != "accounts.google.com") ||
		nonce == "" || subtle.ConstantTimeCompare([]byte(id.Nonce), []byte(nonce)) != 1 || len(id.Audience) != 1 ||
		id.IssuedAt.IsZero() || id.IssuedAt.After(time.Now().Add(time.Minute)) || !id.Expiry.After(time.Now()) {
		return user, errDenied
	}
	if id.Claims(&user) != nil || !user.Verified || (user.Party != "" && user.Party != cfg.ClientID) ||
		len(user.Subject) == 0 || len(user.Subject) > 255 || strings.IndexFunc(user.Subject, func(r rune) bool { return r < 33 || r > 126 }) >= 0 {
		return user, errDenied
	}
	user.Email = validator.NormalizeEmail(user.Email)
	if validator.Email(user.Email) != nil {
		return user, errDenied
	}
	return user, nil
}

type googleInput struct{ Action, Password, Next, Locale string }

func (g *googleFlow) action(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json")
	ctx := r.Context()
	var in googleInput
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&in) != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	id, logged := auth.FromContext(ctx)
	cfg := g.config()
	enabled := cfg.ClientID != "" && cfg.ClientSecret != ""
	if in.Action == "status" {
		result := map[string]bool{"enabled": enabled}
		if logged {
			var password, linked, proof bool
			err := g.db.QueryRowContext(ctx, `SELECT u.password_hash IS NOT NULL, a.user_id IS NOT NULL, coalesce(s.google_proof_until>now(),false)
 FROM users u JOIN sessions s ON s.user_id=u.id LEFT JOIN google_accounts a ON a.user_id=u.id
 WHERE s.id=? AND u.id=? AND s.expires_at>now()`, id.SessionID, id.UserID).Scan(&password, &linked, &proof)
			if err != nil {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			result["password"] = password
			result["linked"] = linked
			result["proof"] = proof
		}
		_ = json.NewEncoder(w).Encode(result)
		return
	}
	s := g.account
	if s.d.Limiter.Take(ratelimit.GoogleAction, reqctx.ClientIP(ctx)) != nil {
		w.WriteHeader(http.StatusTooManyRequests)
		return
	}
	if !enabled && in.Action != "disconnect" {
		w.WriteHeader(http.StatusForbidden)
		return
	}
	switch in.Action {
	case "login":
		if logged {
			w.WriteHeader(http.StatusConflict)
			return
		}
	case "link", "disconnect":
		if !logged || in.Password == "" {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		u, err := s.checkPassword(ctx, ratelimit.ChangePassword, "password", &in.Password)
		if err != nil || u.PasswordHash == "" {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		if in.Action == "disconnect" {
			err = g.db.RunInTx(ctx, nil, func(ctx context.Context, tx bun.Tx) error {
				var uid string
				if e := tx.QueryRowContext(ctx, `SELECT u.id FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.id=? AND u.id=? AND s.expires_at>now() AND u.password_hash=? FOR UPDATE`, id.SessionID, id.UserID, u.PasswordHash).Scan(&uid); e != nil {
					return e
				}
				if e := tx.QueryRowContext(ctx, "DELETE FROM google_accounts WHERE user_id=? RETURNING user_id", uid).Scan(&uid); e != nil {
					return e
				}
				_, e := tx.ExecContext(ctx, "DELETE FROM sessions WHERE user_id=?", uid)
				return e
			})
			if err != nil {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			s.d.Sessions.Clear(w)
			w.WriteHeader(http.StatusNoContent)
			return
		}
	case "prove":
		if !logged {
			w.WriteHeader(http.StatusForbidden)
			return
		}
	default:
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	if in.Locale != "ja" {
		in.Locale = "en"
	}
	switch in.Next {
	case "/dashboard", "/artists", "/reviews", "/songs", "/profile":
	default:
		in.Next = "/dashboard"
	}
	state, digest := newToken()
	nonce, _ := newToken()
	pkce := oauth2.GenerateVerifier()
	_, err := g.db.ExecContext(ctx, `INSERT INTO google_requests(digest,nonce,verifier,purpose,destination,locale,session_id,owner_id)
 VALUES(?,?,?,?,?,?,NULLIF(?,'')::uuid,NULLIF(?,'')::uuid)`, digest, nonce, pkce, in.Action, in.Next, in.Locale, id.SessionID, id.UserID)
	if err != nil {
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	g.cookie(w, state, 600)
	options := []oauth2.AuthCodeOption{oauth2.S256ChallengeOption(pkce), oidc.Nonce(nonce), oauth2.SetAuthURLParam("prompt", "select_account")}
	_ = json.NewEncoder(w).Encode(map[string]string{"url": cfg.AuthCodeURL(state, options...)})
}
func (g *googleFlow) cookie(w http.ResponseWriter, value string, age int) {
	http.SetCookie(w, &http.Cookie{Name: stateCookie, Value: value, MaxAge: age, Path: callbackPath, HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: g.account.d.Config.SecureCookies()})
}

type pendingGoogle struct{ purpose, next, locale, nonce, pkce, session, owner string }

func (g *googleFlow) callback(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	id, logged := auth.FromContext(ctx)
	dest := "/login?google=failed"
	if logged {
		dest = "/profile?google=failed"
	}
	defer func() { http.Redirect(w, r, dest, http.StatusSeeOther) }()
	if g.account.d.Limiter.Take(ratelimit.GoogleCallback, reqctx.ClientIP(ctx)) != nil {
		return
	}
	q := r.URL.Query()
	c, err := r.Cookie(stateCookie)
	if r.Method != http.MethodGet || err != nil || len(q["state"]) != 1 || len(c.Value) != 43 || subtle.ConstantTimeCompare([]byte(c.Value), []byte(q.Get("state"))) != 1 {
		return
	}
	g.cookie(w, "", -1)
	var p pendingGoogle
	err = g.db.QueryRowContext(ctx, `DELETE FROM google_requests WHERE digest=? AND expires_at>now()
 RETURNING purpose,destination,locale,nonce,verifier,coalesce(session_id::text,''),coalesce(owner_id::text,'')`, hashToken(c.Value)).Scan(&p.purpose, &p.next, &p.locale, &p.nonce, &p.pkce, &p.session, &p.owner)
	if err != nil || p.session != id.SessionID || p.owner != id.UserID || g.config().ClientID == "" {
		return
	}
	if q.Has("error") || len(q["code"]) != 1 || q.Get("code") == "" {
		return
	}
	user, err := g.verify(ctx, q.Get("code"), p.pkce, p.nonce)
	if err != nil {
		return
	}
	session, err := g.resolve(ctx, &p, user, r.UserAgent())
	if err != nil || g.account.d.Sessions.Issue(w, session) != nil {
		return
	}
	if p.purpose == "login" {
		dest = p.next
	} else {
		dest = "/profile?google=done"
	}
}

// Serialize competing callbacks for one subject. Bind link and proof to the
// live initiating session, rotate it, then publish its replacement after commit.
func (g *googleFlow) resolve(ctx context.Context, p *pendingGoogle, user googleIdentity, agent string) (*storage.Session, error) {
	var fresh *storage.Session
	err := g.db.RunInTx(ctx, nil, func(ctx context.Context, tx bun.Tx) error {
		if _, e := tx.ExecContext(ctx, "SELECT pg_advisory_xact_lock(hashtextextended(?,0))", user.Subject); e != nil {
			return e
		}
		uid := p.owner
		create := p.purpose == "link"
		if p.purpose != "login" {
			if e := tx.QueryRowContext(ctx, "DELETE FROM sessions WHERE id=? AND user_id=? AND expires_at>now() RETURNING user_id", p.session, p.owner).Scan(&uid); e != nil {
				return e
			}
			if p.purpose == "prove" {
				if e := tx.QueryRowContext(ctx, "SELECT user_id FROM google_accounts WHERE user_id=? AND subject=? FOR UPDATE", uid, user.Subject).Scan(&uid); e != nil {
					return e
				}
			}
		} else {
			err := tx.QueryRowContext(ctx, "SELECT user_id FROM google_accounts WHERE subject=? AND issuer=? FOR UPDATE", user.Subject, issuer).Scan(&uid)
			if errors.Is(err, sql.ErrNoRows) {
				// An occupied recovery address fails the unique constraint. Never merge on email.
				err = tx.QueryRowContext(ctx, "INSERT INTO users(email,name,language) VALUES(?,?,?) RETURNING id", user.Email, "Singer", p.locale).Scan(&uid)
				p.next = "/profile?google=welcome"
				create = true
			}
			if err != nil {
				return err
			}
		}
		if create {
			if _, e := tx.ExecContext(ctx, "INSERT INTO google_accounts(user_id,subject) VALUES(?,?)", uid, user.Subject); e != nil {
				return e
			}
		}
		fresh = g.account.d.Sessions.NewSession(uid, agent)
		if _, e := tx.NewInsert().Model(fresh).Exec(ctx); e != nil {
			return e
		}
		if p.purpose == "prove" {
			_, e := tx.ExecContext(ctx, "UPDATE sessions SET google_proof_until=now()+interval '3 minutes' WHERE id=?", fresh.ID)
			return e
		}
		return nil
	})
	return fresh, err
}
