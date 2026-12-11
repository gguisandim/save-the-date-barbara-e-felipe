-- Apply to QA first, then production before deploying the admin update.
-- Stores only record IDs and manual decisions, never plaintext addresses.
BEGIN;
CREATE TABLE IF NOT EXISTS admin_household_decisions (
  invitation_a UUID NOT NULL REFERENCES invitation_addresses(id) ON DELETE CASCADE,
  invitation_b UUID NOT NULL REFERENCES invitation_addresses(id) ON DELETE CASCADE,
  together BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (invitation_a, invitation_b),
  CHECK (invitation_a < invitation_b)
);
CREATE INDEX IF NOT EXISTS admin_household_decisions_b_idx ON admin_household_decisions(invitation_b);
COMMIT;
