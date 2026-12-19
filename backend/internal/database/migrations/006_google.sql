-- +goose Up
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
CREATE TABLE google_accounts (
 user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 issuer text NOT NULL DEFAULT 'https://accounts.google.com' CHECK (issuer='https://accounts.google.com'),
 subject varchar(255) NOT NULL CHECK(length(subject)>0),
 UNIQUE(issuer,subject)
);
ALTER TABLE sessions ADD COLUMN google_proof_until timestamptz;
CREATE TABLE google_requests (
 digest bytea PRIMARY KEY,
 nonce text NOT NULL,
 verifier text NOT NULL,
 purpose text NOT NULL CHECK(purpose IN ('login','link','prove')),
 destination text NOT NULL,
 locale text NOT NULL,
 session_id uuid REFERENCES sessions(id) ON DELETE CASCADE,
 owner_id uuid REFERENCES users(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
 CHECK ((purpose='login' AND session_id IS NULL AND owner_id IS NULL)
 OR (purpose<>'login' AND session_id IS NOT NULL AND owner_id IS NOT NULL))
);
CREATE INDEX google_expiry ON google_requests(expires_at);
-- +goose Down
-- Refuse rollback until every Google-only user adds a password.
ALTER TABLE users ALTER COLUMN password_hash SET NOT NULL;
DROP TABLE google_requests;
ALTER TABLE sessions DROP COLUMN google_proof_until;
DROP TABLE google_accounts;
