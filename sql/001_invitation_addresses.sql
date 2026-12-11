-- Safe to run again; does not delete existing records.
CREATE TABLE IF NOT EXISTS invitation_addresses (
    id UUID PRIMARY KEY,
    encrypted_payload TEXT NOT NULL,
    iv TEXT NOT NULL,
    auth_tag TEXT NOT NULL,
    ip_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS invitation_addresses_ip_created
ON invitation_addresses (ip_hash, created_at);
