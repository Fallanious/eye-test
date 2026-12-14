BEGIN;

ALTER TABLE teams
    ADD COLUMN league_id text NOT NULL DEFAULT '00' CHECK (league_id IN ('00', '20')),
    DROP CONSTRAINT teams_abbr_key,
    ADD UNIQUE (league_id, abbr),
    ADD UNIQUE (league_id, id);

ALTER TABLE games
    ADD COLUMN league_id text NOT NULL DEFAULT '00' CHECK (league_id IN ('00', '20')),
    ADD COLUMN source_game_id text,
    ALTER COLUMN bbref_id DROP NOT NULL,
    ADD UNIQUE (league_id, source_game_id),
    ADD CHECK ((league_id = '00' AND bbref_id IS NOT NULL)
            OR (league_id = '20' AND source_game_id IS NOT NULL
                AND source_game_id ~ '^20[0-9]{8}$' AND bbref_id IS NULL)),
    ADD FOREIGN KEY (league_id, home_team_id) REFERENCES teams (league_id, id),
    ADD FOREIGN KEY (league_id, away_team_id) REFERENCES teams (league_id, id);

COMMIT;
