package config

import "testing"

func TestDefaultsAreProductionAndSecretsChecked(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("APP_ENV", "")
	t.Setenv("JWT_SECRET", "your-super-secret-jwt-key-change-this")
	if _, err := Load(); err == nil {
		t.Fatal("placeholder secret accepted in production")
	}
	t.Setenv("JWT_SECRET", "short")
	if _, err := Load(); err == nil {
		t.Fatal("short secret accepted in production")
	}
	t.Setenv("JWT_SECRET", "0123456789abcdef0123456789abcdef!")
	t.Setenv("CORS_ORIGINS", "https://a.example, https://b.example/")
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Environment != EnvProduction || !cfg.SecureCookies() || cfg.IsDevelopment() {
		t.Error("default environment is not production")
	}
	if len(cfg.CORSOrigins) != 2 || cfg.CORSOrigins[1] != "https://b.example" || cfg.FrontendURL != "https://a.example" {
		t.Errorf("origins: %v frontend %s", cfg.CORSOrigins, cfg.FrontendURL)
	}

	t.Setenv("APP_ENV", "development")
	t.Setenv("JWT_SECRET", "dev")
	if _, err := Load(); err != nil {
		t.Errorf("short secret refused in development: %v", err)
	}
	t.Setenv("SMTP_HOST", "smtp.example.com")
	t.Setenv("SMTP_FROM", "")
	if _, err := Load(); err == nil {
		t.Error("SMTP without SMTP_FROM accepted")
	}
}

func TestGoogleOrigin(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("APP_ENV", "production")
	t.Setenv("JWT_SECRET", "0123456789abcdef0123456789abcdef!")
	t.Setenv("CORS_ORIGINS", "https://karaoke.example")
	t.Setenv("GOOGLE_CLIENT_ID", "client")
	for _, tc := range []struct {
		origin, secret string
		enabled        bool
	}{
		{"https://karaoke.example", "", false}, {"http://karaoke.example", "fixture", false},
		{"https://user@karaoke.example", "fixture", false}, {"https://karaoke.example/path", "fixture", false},
		{"https://karaoke.example", "fixture", true},
	} {
		t.Setenv("FRONTEND_URL", tc.origin)
		t.Setenv("GOOGLE_CLIENT_SECRET", tc.secret)
		cfg, err := Load()
		if err != nil || (cfg.GoogleID != "") != tc.enabled {
			t.Fatalf("origin %s: %v", tc.origin, err)
		}
	}
}

func TestPortAndCORSValidation(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("APP_ENV", "development")
	t.Setenv("JWT_SECRET", "dev")
	t.Setenv("PORT", "99999")
	if _, err := Load(); err == nil {
		t.Error("out-of-range PORT accepted")
	}
	t.Setenv("PORT", "4000")
	t.Setenv("CORS_ORIGINS", "javascript://evil.example")
	if _, err := Load(); err == nil {
		t.Error("non-http CORS origin accepted")
	}
}
