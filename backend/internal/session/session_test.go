package session

import (
	"net/http/httptest"
	"testing"
	"time"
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
