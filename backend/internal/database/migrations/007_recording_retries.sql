-- +goose Up
-- Existing takes have no request ID and remain independent.
ALTER TABLE reviews ADD COLUMN request_id uuid, ADD COLUMN request_digest bytea,
 ADD CONSTRAINT reviews_request_pair CHECK ((request_id IS NULL) = (request_digest IS NULL));
CREATE UNIQUE INDEX reviews_request_unique ON reviews(user_id,request_id) WHERE request_id IS NOT NULL;
-- +goose Down
ALTER TABLE reviews DROP COLUMN request_id, DROP COLUMN request_digest;
