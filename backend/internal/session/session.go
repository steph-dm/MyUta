// Package session manages login sessions: a row in the sessions table plus a
// signed HttpOnly cookie that names it. Sessions slide: an active session is
// extended when less than half of its lifetime remains.
package session

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/steph-dm/MyUta/backend/internal/auth"
	"github.com/steph-dm/MyUta/backend/internal/storage"
)

// CookieName is the session cookie.
const CookieName = "myuta_session"

type Manager struct {
	store  storage.Store
	secret string
	ttl    time.Duration
	secure bool
	now    func() time.Time
}

func NewManager(store storage.Store, secret string, ttl time.Duration, secureCookies bool) *Manager {
	return &Manager{
		store:  store,
		secret: secret,
		ttl:    ttl,
		secure: secureCookies,
		now:    time.Now,
	}
}

// Start creates a session for the user and sets the cookie.
func (m *Manager) Start(ctx context.Context, w http.ResponseWriter, userID, userAgent string) (string, error) {
	s := m.NewSession(userID, userAgent)
	if err := m.store.CreateSession(ctx, s); err != nil {
		return "", err
	}
	if err := m.setCookie(w, userID, s.ID, s.ExpiresAt); err != nil {
		return "", err
	}
	return s.ID, nil
}

// Authenticate reads the cookie and returns the caller. A missing or invalid
// cookie is not an error (anonymous request). An error means the session
// could not be checked (database unavailable) and must not be treated as
// "logged out".
func (m *Manager) Authenticate(ctx context.Context, w http.ResponseWriter, r *http.Request) (auth.Identity, bool, error) {
	c, err := r.Cookie(CookieName)
	if err != nil || c.Value == "" {
		return auth.Identity{}, false, nil //nolint:nilerr // no cookie means "anonymous"
	}
	userID, sessionID, err := auth.ParseSession(c.Value, m.secret)
	if err != nil {
		m.Clear(w)
		return auth.Identity{}, false, nil //nolint:nilerr // an invalid cookie means "anonymous", not a failure
	}

	s, err := m.lookup(ctx, sessionID)
	switch {
	case errors.Is(err, storage.ErrNotFound):
		m.Clear(w)                         // revoked or expired
		return auth.Identity{}, false, nil //nolint:nilerr // a revoked session means "anonymous"
	case err != nil:
		return auth.Identity{}, false, err
	}
	if s.UserID != userID || !m.now().Before(s.ExpiresAt) {
		m.Clear(w)
		return auth.Identity{}, false, nil
	}

	// Sliding expiry: extend active sessions in the second half of their life.
	if s.ExpiresAt.Sub(m.now()) < m.ttl/2 {
		newExp := m.now().Add(m.ttl)
		if err := m.store.ExtendSession(ctx, sessionID, newExp); err == nil {
			_ = m.setCookie(w, userID, sessionID, newExp)
		}
	}
	return auth.Identity{UserID: userID, SessionID: sessionID}, true, nil
}

// lookup retries once on connection errors (e.g. a pooled connection killed
// by a database restart) before reporting the database as unavailable.
func (m *Manager) lookup(ctx context.Context, sessionID string) (*storage.Session, error) {
	s, err := m.store.GetSession(ctx, sessionID)
	if errors.Is(err, storage.ErrUnavailable) {
		select {
		case <-ctx.Done():
			return nil, err
		case <-time.After(100 * time.Millisecond):
		}
		s, err = m.store.GetSession(ctx, sessionID)
	}
	return s, err
}

// End deletes the current session, then clears the cookie. When the session could not be
// deleted the cookie stays: the caller is told that they are still signed in, and can retry.
func (m *Manager) End(ctx context.Context, w http.ResponseWriter, sessionID string) error {
	if sessionID != "" {
		if err := m.store.DeleteSession(ctx, sessionID); err != nil {
			return err
		}
	}
	m.Clear(w)
	return nil
}

// EndOthers deletes every session of the user except keepID ("" deletes all).
func (m *Manager) EndOthers(ctx context.Context, userID, keepID string) error {
	return m.store.DeleteUserSessions(ctx, userID, keepID)
}

// Clear removes the cookie from the browser.
func (m *Manager) Clear(w http.ResponseWriter) {
	if w == nil {
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name: CookieName, Value: "", Path: "/", MaxAge: -1,
		HttpOnly: true, Secure: m.secure, SameSite: http.SameSiteLaxMode,
	})
}

func (m *Manager) setCookie(w http.ResponseWriter, userID, sessionID string, expires time.Time) error {
	if w == nil {
		return nil
	}
	token, err := auth.SignSession(m.secret, userID, sessionID, m.now(), expires)
	if err != nil {
		return err
	}
	maxAge := int(expires.Sub(m.now()).Seconds())
	if maxAge < 0 {
		maxAge = 0
	}
	http.SetCookie(w, &http.Cookie{
		Name: CookieName, Value: token, Path: "/", Expires: expires,
		MaxAge:   maxAge,
		HttpOnly: true, Secure: m.secure, SameSite: http.SameSiteLaxMode,
	})
	return nil
}

func truncateUA(ua string) *string {
	ua = strings.TrimSpace(ua)
	if ua == "" {
		return nil
	}
	if r := []rune(ua); len(r) > 300 {
		ua = string(r[:300])
	}
	return &ua
}

// NewSession allows an identity change and session creation to commit together.
func (m *Manager) NewSession(userID, agent string) *storage.Session {
	return &storage.Session{ID: uuid.NewString(), UserID: userID, ExpiresAt: m.now().Add(m.ttl), UserAgent: truncateUA(agent)}
}

// Issue publishes a cookie only after the session transaction commits.
func (m *Manager) Issue(w http.ResponseWriter, s *storage.Session) error {
	return m.setCookie(w, s.UserID, s.ID, s.ExpiresAt)
}
