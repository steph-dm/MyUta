package mail

import (
	"context"
	"testing"
	"time"

	"github.com/steph-dm/MyUta/backend/internal/config"
)

func TestSMTPSenderPort465RespectsCancelledContext(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	// Port 465 branch uses tls.Dialer.DialContext, so a cancelled ctx fails immediately.
	s := &SMTPSender{cfg: config.SMTP{Host: "127.0.0.1", Port: 465, From: "MyUta <no-reply@example.com>"}}
	start := time.Now()
	err := s.Send(ctx, Message{To: "a@example.com", Subject: "hi", Text: "hello"})
	if err == nil {
		t.Fatal("expected error on cancelled context")
	}
	if time.Since(start) > time.Second {
		t.Fatalf("port 465 send ignored cancelled context, took %v", time.Since(start))
	}
}

func TestEnvelopeAndHeaderSanitization(t *testing.T) {
	if got := envelope("MyUta <no-reply@example.com>"); got != "no-reply@example.com" {
		t.Fatalf("envelope = %q", got)
	}
	if got := envelope("bare@example.com"); got != "bare@example.com" {
		t.Fatalf("envelope = %q", got)
	}
	s := &SMTPSender{cfg: config.SMTP{Host: "127.0.0.1", Port: 25, From: "MyUta <no-reply@example.com>"}}
	for _, msg := range []Message{
		{To: "a@example.com\r\nBcc: evil@example.com", Subject: "hi", Text: "body"},
		{To: "a@example.com", Subject: "hi\nBcc: evil@example.com", Text: "body"},
	} {
		if err := s.Send(context.Background(), msg); err == nil {
			t.Fatalf("header injection accepted: %+v", msg)
		}
	}
}
