-- Execute uma vez no SQL Editor do Neon, no mesmo banco das solicitações.
BEGIN;
ALTER TABLE invitation_addresses ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS admin_login_attempts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ip_hash TEXT NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS admin_login_attempts_time_idx ON admin_login_attempts (attempted_at);
CREATE INDEX IF NOT EXISTS admin_login_attempts_ip_time_idx ON admin_login_attempts (ip_hash, attempted_at);
COMMIT;
