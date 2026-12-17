ALTER TABLE players ADD COLUMN IF NOT EXISTS jersey_number text
    CHECK (jersey_number ~ '^[0-9]{1,2}$');
