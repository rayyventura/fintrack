-- Steps of the getting-started guide that the person chose to skip (keys like 'budget').
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS guide_skipped TEXT[] NOT NULL DEFAULT '{}';
