//go:build integration

package app_test

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	jose "github.com/go-jose/go-jose/v4"
	"github.com/golang-jwt/jwt/v5"
	"github.com/steph-dm/MyUta/backend/internal/app"
	"github.com/steph-dm/MyUta/backend/internal/config"
	"github.com/steph-dm/MyUta/backend/internal/ratelimit"
	tu "github.com/steph-dm/MyUta/backend/internal/testutil"
	"golang.org/x/oauth2"
)

// Rewrite only in the test binary. The real discovery URL, issuer, token
// endpoint and RS256 verifier stay pinned. No request goes to Google.
type fixtureTransport struct {
	local *url.URL
	base  http.RoundTripper
}

func (f fixtureTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	if r.URL.Host == "accounts.google.com" || r.URL.Host == "oauth2.googleapis.com" {
		r = r.Clone(r.Context())
		r.URL.Scheme = f.local.Scheme
		r.URL.Host = f.local.Host
	} else if r.URL.Hostname() != "127.0.0.1" {
		return nil, fmt.Errorf("unexpected network request")
	}
	return f.base.RoundTrip(r)
}

func TestGoogleFlow(t *testing.T) {
	db := tu.MigratedDB(t)
	cfg := &config.Config{Environment: config.EnvDevelopment, JWTSecret: strings.Repeat("x", 48), SessionTTL: time.Hour, GoogleID: "client", GoogleSecret: "fixture", FrontendURL: "http://localhost:3000"}
	a := app.New(cfg, db, &app.Options{})
	defer a.Limiter.Close()
	mux := http.NewServeMux()
	mux.Handle("/", a.Handler)
	if os.Getenv("MYUTA_BROWSER_TEST") == "1" {
		for _, route := range []string{"GET /profile", "GET /dashboard", "GET /login"} {
			mux.HandleFunc(route, func(w http.ResponseWriter, r *http.Request) {
				http.ServeFile(w, r, "../../../frontend/build/index.html")
			})
		}
	}
	srv := httptest.NewServer(mux)
	defer srv.Close()
	const issuer = "https://accounts.google.com"
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	other, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	var rotatedKey atomic.Bool
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/.well-known/openid-configuration":
			_ = json.NewEncoder(w).Encode(map[string]string{"issuer": issuer, "jwks_uri": issuer + "/keys"})
		case "/keys":
			keys := []jose.JSONWebKey{{Key: &key.PublicKey, KeyID: "k", Algorithm: "RS256", Use: "sig"}}
			if rotatedKey.Load() {
				keys = append(keys, jose.JSONWebKey{Key: &other.PublicKey, KeyID: "next", Algorithm: "RS256", Use: "sig"})
			}
			_ = json.NewEncoder(w).Encode(jose.JSONWebKeySet{Keys: keys})
		case "/token":
			parts := strings.Split(r.FormValue("code"), ".")
			if len(parts) != 3 || oauth2.S256ChallengeFromVerifier(r.FormValue("code_verifier")) != parts[1] {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			mode := parts[2]
			claims := jwt.MapClaims{"iss": issuer, "aud": "client", "sub": "stable", "iat": time.Now().Unix(), "exp": time.Now().Add(time.Hour).Unix(), "email": "fixture@example.com", "email_verified": true, "nonce": parts[0]}
			signing := key
			switch mode {
			case "signature":
				signing = other
			case "issuer":
				claims["iss"] = "https://wrong.invalid"
			case "aud":
				claims["aud"] = "other"
			case "party":
				claims["azp"] = "other"
			case "expired":
				claims["exp"] = 1
			case "nonce":
				claims["nonce"] = "wrong"
			case "missing":
				delete(claims, "sub")
			case "unverified":
				claims["email_verified"] = false
			case "rotate":
				rotatedKey.Store(true)
				claims["email"] = "rotate@example.com"
				claims["sub"] = "rotate"
				signing = other
			case "parallel", "claim":
				claims["email"] = mode + "@example.com"
				claims["sub"] = mode
			case "browser":
				claims["email"] = "browser@example.com"
				claims["sub"] = "browser"
			case "changed":
				claims["email"] = "new@example.com"
			case "collision":
				claims["sub"] = "other"
				claims["email"] = "local@example.com"
			case "timeout":
				<-r.Context().Done()
				return
			case "provider":
				w.WriteHeader(http.StatusServiceUnavailable)
				return
			}
			tok := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
			tok.Header["kid"] = "k"
			if mode == "rotate" {
				tok.Header["kid"] = "next"
			}
			signed, e := tok.SignedString(signing)
			if e != nil {
				t.Error(e)
			}
			_ = json.NewEncoder(w).Encode(map[string]string{"access_token": "discard", "id_token": signed, "token_type": "Bearer"})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer provider.Close()
	localURL, _ := url.Parse(provider.URL)
	old := http.DefaultTransport
	http.DefaultTransport = fixtureTransport{localURL, old}
	defer func() { http.DefaultTransport = old }()
	if os.Getenv("MYUTA_BROWSER_TEST") == "1" {
		cmd := exec.CommandContext(t.Context(), "python", "../../../frontend/e2e/google_mock.py", srv.URL)
		if out, e := cmd.CombinedOutput(); e != nil {
			t.Fatalf("browser fixture failed %v: %s", e, out)
		}
		return // Browser journey has its own limiter and disposable database.
	}
	endpoint := srv.URL + "/api/auth/google"
	client := func() *tu.Client {
		c := tu.NewClient(t, srv)
		c.HTTP.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
		return c
	}
	action := func(c *tu.Client, kind, password string, status int) string {
		data, _ := json.Marshal(map[string]string{"action": kind, "password": password, "locale": "ja", "next": "//evil.invalid"})
		req, _ := http.NewRequest(http.MethodPost, endpoint, strings.NewReader(string(data)))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-MyUta-Client", "web")
		res, e := c.HTTP.Do(req)
		if e != nil {
			t.Fatal(e)
		}
		defer res.Body.Close()
		if res.StatusCode != status {
			t.Fatalf("%s: got %d want %d", kind, res.StatusCode, status)
		}
		var out struct{ URL string }
		_ = json.NewDecoder(res.Body).Decode(&out)
		return out.URL
	}
	begin := func(c *tu.Client, kind, mode string) string {
		u, e := url.Parse(action(c, kind, pw, http.StatusOK))
		if e != nil {
			t.Fatal(e)
		}
		q := u.Query()
		if q.Get("scope") != "openid email" || q.Get("code_challenge_method") != "S256" || q.Get("nonce") == "" {
			t.Fatal("unsafe authorization")
		}
		code := q.Get("nonce") + "." + q.Get("code_challenge") + "." + mode
		return endpoint + "/callback?state=" + q.Get("state") + "&code=" + code
	}
	finish := func(c *tu.Client, path, want string) {
		res, e := c.HTTP.Get(path)
		if e != nil {
			t.Fatal(e)
		}
		defer res.Body.Close()
		if res.StatusCode != http.StatusSeeOther || res.Header.Get("Location") != want || res.Header.Get("Cache-Control") != "no-store" {
			t.Fatalf("callback %d location %q want %q", res.StatusCode, res.Header.Get("Location"), want)
		}
	}
	c := client()
	res, e := c.HTTP.Post(endpoint, "application/json", strings.NewReader("{}"))
	if e != nil {
		t.Fatal(e)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusForbidden {
		t.Fatalf("CSRF %d", res.StatusCode)
	}
	const fail = "/login?google=failed"
	expired := begin(c, "login", "ok")
	if _, e = db.ExecContext(t.Context(), "UPDATE google_requests SET expires_at=now()-interval '1 minute'"); e != nil {
		t.Fatal(e)
	}
	finish(c, expired, fail)
	bad := begin(c, "login", "ok")
	finish(c, bad+"&state=bad", fail)
	finish(c, bad+"&error=access_denied", fail)

	for _, mode := range []string{"signature", "issuer", "aud", "party", "expired", "nonce", "missing", "unverified", "provider"} {
		t.Run(mode, func(t *testing.T) { finish(c, begin(c, "login", mode), fail) })
	}
	// Simulate provider failure at the HTTP boundary without waiting out a production timeout.
	timeoutURL := begin(c, "login", "timeout")
	reqTimeout, _ := http.NewRequest(http.MethodGet, timeoutURL, nil)
	ctx, stop := context.WithTimeout(t.Context(), 200*time.Millisecond)
	timeoutRes, timeoutErr := c.HTTP.Do(reqTimeout.WithContext(ctx))
	stop()
	if timeoutRes != nil {
		timeoutRes.Body.Close()
	}
	if !errors.Is(timeoutErr, context.DeadlineExceeded) {
		t.Fatal("timeout fixture was not cancelled")
	}
	finish(c, timeoutURL, fail)
	// Start a new scenario after the negative cases have used the local IP budget.
	a.Limiter.Reset(ratelimit.GoogleAction, "127.0.0.1")
	cancel := begin(c, "login", "ok")
	finish(c, cancel+"&error=access_denied", fail)
	finish(c, cancel, fail)
	path := begin(c, "login", "ok")
	finish(client(), path, fail)
	finish(c, path, "/profile?google=welcome")
	finish(c, path, "/profile?google=failed")
	id := tu.MustOK(t, c.Do("{me{id}}", nil)).String("me", "id")
	if id == "" {
		t.Fatal("no account")
	}
	action(c, "disconnect", pw, http.StatusForbidden)
	const add = `mutation{changePassword(currentPassword:null,newPassword:"Correct-Horse-Battery-9")}`
	if len(c.Do(add, nil).Errors) == 0 {
		t.Fatal("missing proof accepted")
	}
	c2 := client()
	finish(c2, begin(c2, "login", "changed"), "/dashboard")
	me := tu.MustOK(t, c2.Do("{me{id email}}", nil))
	if me.String("me", "id") != id || me.String("me", "email") != "fixture@example.com" {
		t.Fatal("changed identity")
	}
	rotated := client()
	finish(rotated, begin(rotated, "login", "rotate"), "/profile?google=welcome")
	finish(rotated, begin(rotated, "prove", "changed"), "/profile?google=failed")
	finish(rotated, begin(rotated, "prove", "rotate"), "/profile?google=done")
	tu.MustOK(t, rotated.Do(`mutation{deleteAccount(password:null)}`, nil))
	local := client()
	register(t, local, "local@example.com", "Local")
	guest := client()
	finish(guest, begin(guest, "login", "collision"), fail)
	stale := begin(local, "link", "collision")
	finish(guest, stale, fail)
	finish(local, begin(local, "link", "ok"), "/profile?google=failed")
	finish(local, begin(local, "link", "collision"), "/profile?google=done")
	finish(c, begin(c, "prove", "changed"), "/profile?google=done")
	// Validation errors must not burn the single-use Google proof.
	if r := c.Do(`mutation{changePassword(currentPassword:null,newPassword:"short")}`, nil); r.Reason() != "PASSWORD_TOO_SHORT" {
		t.Fatalf("short password with google proof: %+v", r.Errors)
	}
	if r := c.Do(`mutation{changeEmail(newEmail:"not-an-email",password:null){verificationSent}}`, nil); r.Reason() != "INVALID_EMAIL" {
		t.Fatalf("bad email with google proof: %+v", r.Errors)
	}
	tu.MustOK(t, c.Do(add, nil))
	if c2.Do("{me{id}}", nil).Get("me") != nil {
		t.Fatal("old session revived")
	}
	action(c, "disconnect", pw, http.StatusNoContent)
	if c.Do("{me{id}}", nil).Get("me") != nil {
		t.Fatal("disconnect retained session")
	}

	// Two browsers racing for one subject never create two users or transfer a link.
	race := func(left, right *tu.Client, kind, mode string) map[string]int {
		paths := []string{begin(left, kind, mode), begin(right, kind, mode)}
		ch := make(chan string, 2)
		for i, who := range []*tu.Client{left, right} {
			go func() {
				response, err := who.HTTP.Get(paths[i])
				if err != nil {
					ch <- "error"
					return
				}
				defer response.Body.Close()
				ch <- response.Header.Get("Location")
			}()
		}
		results := map[string]int{}
		for range 2 {
			results[<-ch]++
		}
		return results
	}
	left, right := client(), client()
	results := race(left, right, "login", "parallel")
	if results["/profile?google=welcome"] != 1 || results["/dashboard"] != 1 {
		t.Fatal(results)
	}
	if tu.MustOK(t, left.Do("{me{id}}", nil)).String("me", "id") != tu.MustOK(t, right.Do("{me{id}}", nil)).String("me", "id") {
		t.Fatal("duplicate signup")
	}
	left, right = client(), client()
	register(t, left, "one@example.com", "One")
	register(t, right, "two@example.com", "Two")
	results = race(left, right, "link", "claim")
	if results["/profile?google=done"] != 1 || results["/profile?google=failed"] != 1 {
		t.Fatal(results)
	}
	staleClient := client()
	register(t, staleClient, "stale@example.com", "Stale")
	stalePath := begin(staleClient, "link", "browser")
	tu.MustOK(t, staleClient.Do("mutation{logout}", nil))
	finish(staleClient, stalePath, fail)
}
