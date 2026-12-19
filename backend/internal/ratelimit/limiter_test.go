package ratelimit

import (
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/steph-dm/MyUta/backend/internal/apperror"
)

func TestTakeAndFailures(t *testing.T) {
	now := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	l := newWithClock(func() time.Time { return now }, defaultMaxPerRule)
	r := Rule{"t", 2, time.Minute}
	for range 2 {
		if l.Take(r, "a") != nil {
			t.Fatal("first two calls limited")
		}
	}
	err := l.Take(r, "a")
	var ae *apperror.AppError
	if !errors.As(err, &ae) || ae.Code != apperror.CodeRateLimited || ae.Extensions()["retryAfterSeconds"] != 60 {
		t.Fatalf("third call: %v", err)
	}
	if l.Take(r, "b") != nil {
		t.Fatal("keys are not independent")
	}
	now = now.Add(time.Minute)
	if l.Take(r, "a") != nil {
		t.Fatal("window did not reset")
	}

	// failure-only counting: successful checks do not use up the budget
	f := Rule{"f", 1, time.Minute}
	for range 5 {
		if l.Check(f, "u") != nil {
			t.Fatal("checks without failures were limited")
		}
	}
	l.Fail(f, "u")
	if l.Check(f, "u") == nil {
		t.Fatal("limit not reached after a failure")
	}
	l.Reset(f, "u")
	if l.Check(f, "u") != nil {
		t.Fatal("reset did not clear")
	}
}

func TestLimiterBoundsMemoryUnderFlood(t *testing.T) {
	now := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	l := newWithClock(func() time.Time { return now }, 100)
	r := Rule{"flood", 5, time.Hour}
	for i := range 250 {
		_ = l.Take(r, fmt.Sprintf("key-%d", i))
	}
	l.mu.Lock()
	n := len(l.buckets[r.Name].entries)
	l.mu.Unlock()
	if n > 100 {
		t.Fatalf("entries grew past cap: got %d, max 100", n)
	}
}

func TestLimiterFloodIsO1AndIsolatedAcrossRules(t *testing.T) {
	now := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	l := newWithClock(func() time.Time { return now }, 5000)

	// An active LoginIP lockout (15m window) must NOT be evicted by flooding LoginAccount (1h window).
	for range LoginIP.Limit {
		l.Fail(LoginIP, "203.0.113.9")
	}
	if l.Check(LoginIP, "203.0.113.9") == nil {
		t.Fatal("LoginIP should be locked out")
	}

	// Fill capacity and continue flooding; must remain O(1) and preserve LoginIP.
	start := time.Now()
	for i := range 6000 {
		l.Fail(LoginAccount, fmt.Sprintf("flood-%d@example.com", i))
	}
	if elapsed := time.Since(start); elapsed > 50*time.Millisecond {
		t.Fatalf("rate limiter flood stalled for %v (non-O(1) eviction)", elapsed)
	}
	if l.Check(LoginIP, "203.0.113.9") == nil {
		t.Fatal("flooding LoginAccount evicted an active LoginIP lockout")
	}
}
