BEGIN;
ALTER TABLE players
    ADD COLUMN nba_person_id bigint UNIQUE,
    ADD COLUMN g_league_team_id smallint REFERENCES teams(id) ON DELETE SET NULL,
    ALTER COLUMN bbref_id DROP NOT NULL,
    ADD CHECK (bbref_id IS NOT NULL OR nba_person_id IS NOT NULL);
COMMIT;
