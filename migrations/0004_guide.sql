-- The getting-started guide on Home can be hidden per person (and brought back from Settings).
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS guide_dismissed_at TIMESTAMPTZ;
