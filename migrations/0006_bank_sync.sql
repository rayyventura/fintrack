-- Bank sync through Enable Banking (PSD2 account information, read-only).
-- Provider secrets (session ids, account uids) are stored encrypted by the app (AES-256-GCM).

CREATE TABLE IF NOT EXISTS bank_connections (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider        TEXT NOT NULL DEFAULT 'enablebanking',
  aspsp_name      TEXT NOT NULL,
  aspsp_country   CHAR(2) NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','active','expired','revoked','replaced','error')),
  -- SHA-256 of the one-time OAuth-style `state`, so the callback can find its connection.
  state_hash      TEXT,
  session_enc     TEXT,
  valid_until     TIMESTAMPTZ,
  last_synced_at  TIMESTAMPTZ,
  last_error      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bank_connections_user_idx ON bank_connections(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS bank_connections_state_uq ON bank_connections(state_hash) WHERE state_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS bank_accounts (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  connection_id         UUID NOT NULL REFERENCES bank_connections(id) ON DELETE CASCADE,
  -- Stable across reconnections (hash of the bank's account identification), so links survive a new consent.
  identity_hash         TEXT NOT NULL,
  account_uid_enc       TEXT NOT NULL,
  name                  TEXT,
  iban_masked           TEXT,
  currency              CHAR(3) NOT NULL DEFAULT 'EUR',
  financial_account_id  UUID REFERENCES financial_accounts(id) ON DELETE SET NULL,
  -- Never import anything booked before this date (protects opening balances from double counting).
  sync_from             DATE,
  synced_through        DATE,
  last_synced_at        TIMESTAMPTZ,
  last_error            TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS bank_accounts_identity_uq ON bank_accounts(user_id, identity_hash);
CREATE UNIQUE INDEX IF NOT EXISTS bank_accounts_financial_uq ON bank_accounts(financial_account_id) WHERE financial_account_id IS NOT NULL;
