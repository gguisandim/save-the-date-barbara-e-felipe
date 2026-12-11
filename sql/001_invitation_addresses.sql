-- Safe to run again; does not delete existing records.
CREATE TABLE IF NOT EXISTS invitation_addresses (
    id UUID PRIMARY KEY,
    encrypted_payload TEXT NOT NULL,
    iv TEXT NOT NULL,
    auth_tag TEXT NOT NULL,
    ip_hash TEXT NOT NULL,
    submission_key_hash TEXT,
    payload_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS invitation_addresses_ip_created
ON invitation_addresses (ip_hash, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS invitation_addresses_submission_key_uq
ON invitation_addresses (submission_key_hash) WHERE submission_key_hash IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS invitation_addresses_iv_uq
ON invitation_addresses (iv);
