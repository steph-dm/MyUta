//go:build integration

package database_test

import (
	"testing"

	"github.com/pressly/goose/v3"
	"github.com/steph-dm/MyUta/backend/internal/auth"
	"github.com/steph-dm/MyUta/backend/internal/database"
	"github.com/steph-dm/MyUta/backend/internal/testutil"
)

func TestGoogleRollbackGuard(t *testing.T) {
	ctx := t.Context()
	db := testutil.MigratedDB(t)
	p, err := goose.NewProvider(goose.DialectPostgres, db.DB, database.Migrations())
	if err != nil {
		t.Fatal(err)
	}
	if _, err = p.DownTo(ctx, 6); err != nil {
		t.Fatal(err)
	} // roll back post-006 migrations (008, 007) to test 006's rollback guard
	hash, err := auth.HashPassword("Synthetic-account-2026")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "INSERT INTO users(email,name) VALUES('only@example.invalid','Only')"); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "INSERT INTO google_accounts(user_id,subject) SELECT id,'abc' FROM users"); err != nil {
		t.Fatal(err)
	}
	if _, err = p.Down(ctx); err == nil {
		t.Fatal("006 allowed passwordless rollback")
	}
	var n int
	if err = db.QueryRowContext(ctx, "SELECT count(*) FROM google_accounts").Scan(&n); err != nil || n != 1 {
		t.Fatal("failed rollback lost identities")
	}
	if _, err = db.ExecContext(ctx, "UPDATE users SET password_hash=?", hash); err != nil {
		t.Fatal(err)
	}
	if _, err = p.Down(ctx); err != nil {
		t.Fatal(err)
	}
	if err = database.Migrate(ctx, db.DB); err != nil {
		t.Fatal(err)
	}
	var restored string
	if err = db.QueryRowContext(ctx, "SELECT password_hash FROM users").Scan(&restored); err != nil || restored != hash {
		t.Fatal("upgrade changed password")
	}
}
