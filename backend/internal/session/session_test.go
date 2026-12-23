package session

import (
	"context"
	"errors"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/steph-dm/MyUta/backend/internal/storage"
)

func TestSetCookieUsesInjectedClockForMaxAge(t *testing.T) {
	fixed := time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC)
	m := NewManager(nil, "0123456789abcdef0123456789abcdef", 7*24*time.Hour, true)
	m.now = func() time.Time { return fixed }

	rec := httptest.NewRecorder()
	s := m.NewSession("u1", "MyUta-Test")
	if err := m.Issue(rec, s); err != nil {
		t.Fatal(err)
	}
	cookies := rec.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatalf("expected 1 cookie, got %d", len(cookies))
	}
	wantMaxAge := int((7 * 24 * time.Hour).Seconds())
	if cookies[0].MaxAge != wantMaxAge {
		t.Fatalf("MaxAge = %d, want %d (used wall clock instead of injected clock)", cookies[0].MaxAge, wantMaxAge)
	}
	if !cookies[0].HttpOnly || !cookies[0].Secure {
		t.Fatalf("cookie flags missing HttpOnly/Secure: %+v", cookies[0])
	}
}

type sessionStore struct {
	storage.Store
	err error
}

func (s sessionStore) DeleteSession(context.Context, string) error { return s.err }

// The app tells the user "you are still signed in" when logout fails, so the cookie must
// only go once the session is really gone.
func TestEndKeepsTheCookieWhenTheSessionCouldNotBeDeleted(t *testing.T) {
	down := errors.New("database down")
	for _, c := range []struct {
		name    string
		err     error
		cookies int
	}{{"deleted", nil, 1}, {"failed", down, 0}} {
		t.Run(c.name, func(t *testing.T) {
			m := NewManager(sessionStore{err: c.err}, "0123456789abcdef0123456789abcdef", time.Hour, true)
			rec := httptest.NewRecorder()
			if err := m.End(context.Background(), rec, "s1"); !errors.Is(err, c.err) {
				t.Fatalf("End: %v, want %v", err, c.err)
			}
			if got := len(rec.Result().Cookies()); got != c.cookies {
				t.Fatalf("%d cookies changed, want %d", got, c.cookies)
			}
		})
	}
}
