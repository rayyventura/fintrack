-- Initial schema. Money is stored as BIGINT minor units (cents). Never floats.

-- gen_random_uuid() is built into PostgreSQL 13+.

-- ---------- Auth.js ----------
CREATE TABLE users (
  id              TEXT PRIMARY KEY,
  name            TEXT,
  email           TEXT UNIQUE,
  email_verified  TIMESTAMPTZ,
  image           TEXT
);

CREATE TABLE auth_accounts (
  user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type                 TEXT NOT NULL,
  provider             TEXT NOT NULL,
  provider_account_id  TEXT NOT NULL,
  refresh_token        TEXT,
  access_token         TEXT,
  expires_at           INTEGER,
  token_type           TEXT,
  scope                TEXT,
  id_token             TEXT,
  session_state        TEXT,
  PRIMARY KEY (provider, provider_account_id)
);

CREATE TABLE sessions (
  session_token  TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires        TIMESTAMPTZ NOT NULL
);

CREATE TABLE verification_tokens (
  identifier  TEXT NOT NULL,
  token       TEXT NOT NULL,
  expires     TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (identifier, token)
);

-- ---------- App ----------
CREATE TABLE user_settings (
  user_id     TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  timezone    TEXT NOT NULL DEFAULT 'Europe/Lisbon',
  locale      TEXT NOT NULL DEFAULT 'pt-PT',
  currency    CHAR(3) NOT NULL DEFAULT 'EUR',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE financial_accounts (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name                   TEXT NOT NULL,
  type                   TEXT NOT NULL CHECK (type IN ('checking','savings','cash','credit','investment','other')),
  currency               CHAR(3) NOT NULL DEFAULT 'EUR',
  opening_balance_minor  BIGINT NOT NULL DEFAULT 0,
  opening_date           DATE,
  is_archived            BOOLEAN NOT NULL DEFAULT false,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX financial_accounts_user_idx ON financial_accounts(user_id);

CREATE TABLE categories (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  parent_id    UUID REFERENCES categories(id) ON DELETE SET NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('income','expense','both')),
  color        TEXT,
  is_archived  BOOLEAN NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX categories_user_parent_name_uq
  ON categories(user_id, parent_id, lower(name)) NULLS NOT DISTINCT;

CREATE TABLE categorisation_rules (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  field          TEXT NOT NULL DEFAULT 'any' CHECK (field IN ('description','merchant','any')),
  match_type     TEXT NOT NULL CHECK (match_type IN ('contains','equals','starts_with','regex')),
  match_value    TEXT NOT NULL,
  category_id    UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  set_merchant   TEXT,
  priority       INTEGER NOT NULL DEFAULT 100,
  is_enabled     BOOLEAN NOT NULL DEFAULT true,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX categorisation_rules_user_idx ON categorisation_rules(user_id);

CREATE TABLE merchant_aliases (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_type     TEXT NOT NULL CHECK (match_type IN ('contains','equals','starts_with','regex')),
  pattern        TEXT NOT NULL,
  merchant_name  TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX merchant_aliases_user_idx ON merchant_aliases(user_id);

CREATE TABLE recurring_schedules (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  merchant_key   TEXT,
  account_id     UUID REFERENCES financial_accounts(id) ON DELETE SET NULL,
  category_id    UUID REFERENCES categories(id) ON DELETE SET NULL,
  amount_minor   BIGINT NOT NULL,
  currency       CHAR(3) NOT NULL DEFAULT 'EUR',
  cadence        TEXT NOT NULL CHECK (cadence IN ('weekly','monthly','yearly')),
  next_due_on    DATE NOT NULL,
  is_active      BOOLEAN NOT NULL DEFAULT true,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX recurring_schedules_user_idx ON recurring_schedules(user_id);

CREATE TABLE recurring_dismissals (
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  merchant_key  TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, merchant_key)
);

CREATE TABLE transactions (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id               UUID NOT NULL REFERENCES financial_accounts(id) ON DELETE CASCADE,
  type                     TEXT NOT NULL CHECK (type IN ('income','expense','transfer','refund','adjustment')),
  -- Signed from the account's point of view: outflows negative, inflows positive.
  amount_minor             BIGINT NOT NULL,
  currency                 CHAR(3) NOT NULL,
  occurred_on              DATE NOT NULL,
  booked_on                DATE,
  status                   TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('pending','booked','cancelled')),
  description              TEXT NOT NULL,
  merchant_name            TEXT,
  category_id              UUID REFERENCES categories(id) ON DELETE SET NULL,
  category_source          TEXT CHECK (category_source IN ('manual','rule','suggestion','import')),
  rule_id                  UUID REFERENCES categorisation_rules(id) ON DELETE SET NULL,
  notes                    TEXT,
  tags                     TEXT[] NOT NULL DEFAULT '{}',
  is_manual                BOOLEAN NOT NULL DEFAULT true,
  transfer_group_id        UUID,
  refund_of_id             UUID REFERENCES transactions(id) ON DELETE SET NULL,
  recurring_id             UUID REFERENCES recurring_schedules(id) ON DELETE SET NULL,
  import_hash              TEXT,
  provider_transaction_id  TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT transactions_sign_ck CHECK (
    (type = 'expense' AND amount_minor <= 0) OR
    (type IN ('income','refund') AND amount_minor >= 0) OR
    (type IN ('transfer','adjustment'))
  )
);
CREATE INDEX transactions_user_date_idx ON transactions(user_id, occurred_on DESC);
CREATE INDEX transactions_account_idx ON transactions(account_id);
CREATE INDEX transactions_category_idx ON transactions(category_id);
CREATE INDEX transactions_transfer_group_idx ON transactions(transfer_group_id) WHERE transfer_group_id IS NOT NULL;
CREATE UNIQUE INDEX transactions_import_hash_uq ON transactions(account_id, import_hash) WHERE import_hash IS NOT NULL;
CREATE UNIQUE INDEX transactions_provider_id_uq ON transactions(account_id, provider_transaction_id) WHERE provider_transaction_id IS NOT NULL;

CREATE TABLE budgets (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id          UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  period               TEXT NOT NULL DEFAULT 'monthly' CHECK (period IN ('monthly')),
  amount_minor         BIGINT NOT NULL CHECK (amount_minor > 0),
  alert_threshold_pct  INTEGER NOT NULL DEFAULT 80 CHECK (alert_threshold_pct BETWEEN 1 AND 100),
  starts_on            DATE NOT NULL,
  ends_on              DATE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX budgets_user_idx ON budgets(user_id);

CREATE TABLE savings_goals (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name                 TEXT NOT NULL,
  target_amount_minor  BIGINT NOT NULL CHECK (target_amount_minor > 0),
  target_date          DATE,
  status               TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','achieved','archived')),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX savings_goals_user_idx ON savings_goals(user_id);

CREATE TABLE goal_contributions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id         UUID NOT NULL REFERENCES savings_goals(id) ON DELETE CASCADE,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_minor    BIGINT NOT NULL,
  contributed_on  DATE NOT NULL,
  note            TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX goal_contributions_goal_idx ON goal_contributions(goal_id);
