-- +goose Up
-- Composite and GIN indexes for per-user review pagination, scoring, library filtering and cleanup.
CREATE INDEX reviews_user_song_date_idx ON reviews (user_id, song_id, performed_on DESC, created_at DESC);
CREATE INDEX reviews_user_song_machine_score_idx ON reviews (user_id, song_id, machine_type, score DESC);
CREATE INDEX reviews_user_machine_score_idx ON reviews (user_id, machine_type, score DESC, performed_on DESC, created_at DESC, id DESC);
CREATE INDEX reviews_user_score_idx ON reviews (user_id, score DESC, performed_on DESC, created_at DESC, id DESC);
CREATE INDEX songs_user_artist_title_idx ON songs (user_id, artist_id, title_key);
CREATE INDEX songs_genres_gin_idx ON songs USING GIN (genres);
CREATE INDEX song_goals_user_song_idx ON song_goals (user_id, song_id);
CREATE INDEX auth_tokens_expires_idx ON auth_tokens (expires_at);
CREATE INDEX google_requests_session_idx ON google_requests (session_id) WHERE session_id IS NOT NULL;

-- +goose Down
DROP INDEX IF EXISTS google_requests_session_idx;
DROP INDEX IF EXISTS auth_tokens_expires_idx;
DROP INDEX IF EXISTS song_goals_user_song_idx;
DROP INDEX IF EXISTS songs_genres_gin_idx;
DROP INDEX IF EXISTS songs_user_artist_title_idx;
DROP INDEX IF EXISTS reviews_user_score_idx;
DROP INDEX IF EXISTS reviews_user_machine_score_idx;
DROP INDEX IF EXISTS reviews_user_song_machine_score_idx;
DROP INDEX IF EXISTS reviews_user_song_date_idx;
