-- Non-destructive security migration. Run before deploying the matching code.
-- It never reads or changes encrypted payload contents.
BEGIN;

ALTER TABLE invitation_addresses
  ADD COLUMN IF NOT EXISTS submission_key_hash TEXT,
  ADD COLUMN IF NOT EXISTS payload_hash TEXT;

-- AES-GCM requires a unique 96-bit IV for every payload encrypted by one key.
-- Stop safely if historical duplicates exist instead of silently accepting them.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM invitation_addresses GROUP BY iv HAVING COUNT(*) > 1) THEN
    RAISE EXCEPTION 'Duplicate invitation IVs detected; investigate before continuing';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS invitation_addresses_iv_uq
  ON invitation_addresses (iv);
CREATE UNIQUE INDEX IF NOT EXISTS invitation_addresses_submission_key_uq
  ON invitation_addresses (submission_key_hash) WHERE submission_key_hash IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invitation_iv_base64_length') THEN
    ALTER TABLE invitation_addresses ADD CONSTRAINT invitation_iv_base64_length
      CHECK (octet_length(decode(iv, 'base64')) = 12) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invitation_tag_base64_length') THEN
    ALTER TABLE invitation_addresses ADD CONSTRAINT invitation_tag_base64_length
      CHECK (octet_length(decode(auth_tag, 'base64')) = 16) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invitation_payload_bounds') THEN
    ALTER TABLE invitation_addresses ADD CONSTRAINT invitation_payload_bounds
      CHECK (length(encrypted_payload) BETWEEN 4 AND 32768) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invitation_ip_hash_shape') THEN
    ALTER TABLE invitation_addresses ADD CONSTRAINT invitation_ip_hash_shape
      CHECK (ip_hash ~ '^[0-9a-f]{64}$') NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invitation_submission_hash_shape') THEN
    ALTER TABLE invitation_addresses ADD CONSTRAINT invitation_submission_hash_shape
      CHECK (submission_key_hash IS NULL OR submission_key_hash ~ '^[0-9a-f]{64}$') NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invitation_payload_hash_shape') THEN
    ALTER TABLE invitation_addresses ADD CONSTRAINT invitation_payload_hash_shape
      CHECK (payload_hash IS NULL OR payload_hash ~ '^[0-9a-f]{64}$') NOT VALID;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  CHECK (expires_at > created_at)
);
CREATE INDEX IF NOT EXISTS admin_sessions_expiry_idx ON admin_sessions (expires_at);

CREATE TABLE IF NOT EXISTS admin_login_attempts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ip_hash TEXT NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS admin_login_attempts_time_idx ON admin_login_attempts (attempted_at);
CREATE INDEX IF NOT EXISTS admin_login_attempts_ip_time_idx ON admin_login_attempts (ip_hash, attempted_at);

COMMIT;
