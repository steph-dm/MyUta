// Package ratelimit implements in-process fixed-window rate limits.
//
// The limits are per process. With several backend instances each instance
// counts separately; move the counters to the database or Redis if that matters.
package ratelimit

import (
	"container/list"
	"sync"
	"time"

	"github.com/steph-dm/MyUta/backend/internal/apperror"
)

// Rule is one named limit.
type Rule struct {
	Name   string
	Limit  int
	Window time.Duration
}

// All rules live here so the numbers can be reviewed in one place.
var (
	LoginIP            = Rule{"login-ip", 10, 15 * time.Minute}     // failed logins per client address
	LoginAccount       = Rule{"login-account", 20, time.Hour}       // failed logins per e-mail address
	Register           = Rule{"register-ip", 5, time.Hour}          // attempts per client address
	PasswordResetIP    = Rule{"pwreset-ip", 5, time.Hour}           // requests per client address
	PasswordResetEmail = Rule{"pwreset-email", 3, time.Hour}        // requests per e-mail address
	VerificationMail   = Rule{"verify-mail", 3, time.Hour}          // resend requests per user
	ChangePassword     = Rule{"change-password", 5, time.Hour}      // wrong current password per user
	ChangeEmail        = Rule{"change-email", 5, time.Hour}         // wrong password per user
	DeleteAccount      = Rule{"delete-account", 5, time.Hour}       // wrong password per user
	OCR                = Rule{"ocr", 20, time.Hour}                 // screenshot reads per user
	YouTubeSearch      = Rule{"youtube", 30, time.Hour}             // searches per user
	Import             = Rule{"import", 10, time.Hour}              // imports per user
	Export             = Rule{"export", 20, time.Hour}              // exports per user
	GoogleAction       = Rule{"google", 24, 10 * time.Minute}       // OAuth flow starts/actions per IP
	GoogleCallback     = Rule{"google-cb", 60, 10 * time.Minute}    // OAuth callback attempts per IP
	TokenRedeem        = Rule{"token-redeem", 20, 15 * time.Minute} // reset/verify token attempts per address
)

// defaultMaxPerRule bounds memory per rule so flooding one rule (e.g. random
// e-mails on LoginAccount) cannot evict entries from another rule (e.g. LoginIP)
// and eviction always stays O(1).
const defaultMaxPerRule = 10_000

type entry struct {
	key     string
	count   int
	resetAt time.Time
}

type ruleBucket struct {
	entries map[string]*list.Element
	order   *list.List
}

type Limiter struct {
	mu         sync.Mutex
	buckets    map[string]*ruleBucket
	now        func() time.Time
	done       chan struct{}
	maxPerRule int
}

func New() *Limiter {
	l := newWithClock(time.Now, defaultMaxPerRule)
	go l.cleanup(5 * time.Minute)
	return l
}

func newWithClock(now func() time.Time, maxPerRule int) *Limiter {
	return &Limiter{
		buckets:    map[string]*ruleBucket{},
		now:        now,
		done:       make(chan struct{}),
		maxPerRule: maxPerRule,
	}
}

func (l *Limiter) Close() { close(l.done) }

// Check fails if the limit is already reached, without counting this call.
// Use it with Fail for limits that only count failures.
func (l *Limiter) Check(r Rule, k string) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	b := l.buckets[r.Name]
	if b == nil {
		return nil
	}
	elem := b.entries[k]
	if elem == nil {
		return nil
	}
	e := elem.Value.(*entry)
	now := l.now()
	if now.Before(e.resetAt) && e.count >= r.Limit {
		return apperror.RateLimited(e.resetAt.Sub(now))
	}
	return nil
}

// Fail records one failure.
func (l *Limiter) Fail(r Rule, k string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.hitLocked(r, k)
}

// Take counts this call and fails when the limit is exceeded. Use it for
// actions that cost something whether they succeed or not.
func (l *Limiter) Take(r Rule, k string) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	e := l.hitLocked(r, k)
	if e.count > r.Limit {
		return apperror.RateLimited(e.resetAt.Sub(l.now()))
	}
	return nil
}

// Reset clears a key, e.g. after a successful login.
func (l *Limiter) Reset(r Rule, k string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	b := l.buckets[r.Name]
	if b == nil {
		return
	}
	if elem, ok := b.entries[k]; ok {
		b.order.Remove(elem)
		delete(b.entries, k)
	}
}

func (l *Limiter) hitLocked(r Rule, k string) *entry {
	now := l.now()
	b := l.buckets[r.Name]
	if b == nil {
		b = &ruleBucket{entries: map[string]*list.Element{}, order: list.New()}
		l.buckets[r.Name] = b
	}
	if elem, ok := b.entries[k]; ok {
		e := elem.Value.(*entry)
		if !now.Before(e.resetAt) {
			e.count = 0
			e.resetAt = now.Add(r.Window)
		}
		e.count++
		b.order.MoveToFront(elem)
		return e
	}
	capLimit := l.maxPerRule
	if capLimit <= 0 {
		capLimit = defaultMaxPerRule
	}
	for len(b.entries) >= capLimit {
		oldest := b.order.Back()
		if oldest == nil {
			break
		}
		b.order.Remove(oldest)
		delete(b.entries, oldest.Value.(*entry).key)
	}
	e := &entry{key: k, count: 1, resetAt: now.Add(r.Window)}
	b.entries[k] = b.order.PushFront(e)
	return e
}

func (l *Limiter) cleanup(every time.Duration) {
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		select {
		case <-l.done:
			return
		case <-t.C:
			now := l.now()
			l.mu.Lock()
			for name, b := range l.buckets {
				for elem := b.order.Back(); elem != nil; {
					prev := elem.Prev()
					e := elem.Value.(*entry)
					if !now.Before(e.resetAt) {
						b.order.Remove(elem)
						delete(b.entries, e.key)
					}
					elem = prev
				}
				if len(b.entries) == 0 {
					delete(l.buckets, name)
				}
			}
			l.mu.Unlock()
		}
	}
}
