"""Exercise catalog joins and pagination with a small in-memory relational fixture."""
import sqlite3

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from flask import Flask
import pytest

from routes import players


@pytest.fixture
def catalog(monkeypatch, request):
    db = sqlite3.connect(':memory:')
    db.executescript('''
        CREATE TABLE teams (id INTEGER PRIMARY KEY, abbr TEXT);
        CREATE TABLE players (id INTEGER PRIMARY KEY, bbref_id TEXT, full_name TEXT,
                              position TEXT, headshot_url TEXT, team_id INTEGER);
        CREATE TABLE games (id INTEGER PRIMARY KEY, season TEXT);
        CREATE TABLE clips (id INTEGER PRIMARY KEY, game_id INTEGER);
        CREATE TABLE clip_players (player_id INTEGER, clip_id INTEGER);
        INSERT INTO teams VALUES (1, 'BOS'), (2, 'NYK'), (3, 'LAL');
        INSERT INTO players VALUES
            (1, 'a', 'Alpha', 'PG', NULL, 1),
            (2, 'b', 'Bravo', 'C', NULL, 2),
            (3, 'c', 'Charlie', 'SF', NULL, NULL),
            (4, 'd', 'Delta', 'PG', NULL, 1),
            (5, 'e', 'Echo', 'SG', NULL, 1),
            (6, 'f', 'Foxtrot', 'PF', NULL, 1);
        ALTER TABLE players ADD COLUMN jersey_number TEXT;
        UPDATE players SET jersey_number = '00' WHERE id = 1;
        ALTER TABLE players ADD COLUMN nba_person_id INTEGER;
        ALTER TABLE players ADD COLUMN g_league_team_id INTEGER;
        ALTER TABLE players ADD COLUMN first_name TEXT;
        ALTER TABLE players ADD COLUMN last_name TEXT;
        ALTER TABLE teams ADD COLUMN league_id TEXT DEFAULT '00';
        INSERT INTO teams (id, abbr, league_id) VALUES (4, 'WES', '20');
        UPDATE players SET team_id = 4 WHERE id = 3;
        UPDATE players SET g_league_team_id = 4 WHERE id IN (1, 3);
        ALTER TABLE teams ADD COLUMN city TEXT;
        ALTER TABLE teams ADD COLUMN name TEXT;
        ALTER TABLE teams ADD COLUMN created_at DATETIME;
        INSERT INTO games VALUES (1, '2025-26');
        ALTER TABLE games ADD COLUMN league_id TEXT DEFAULT '00';
        INSERT INTO clips VALUES (10, 1), (11, 1);
        INSERT INTO clip_players VALUES (1, 10), (1, 10), (1, 11), (5, 10), (5, 11), (6, 10);
    ''')

    db.executescript(getattr(request, 'param', ''))
    engine = create_engine('sqlite://', creator=lambda: db)
    monkeypatch.setattr(players, 'connect', lambda: (Session(engine), None))
    app = Flask(__name__)
    app.register_blueprint(players.bp)
    yield app.test_client()
    engine.dispose()


def test_catalog_includes_zero_clip_players_and_empty_teams(catalog):
    response = catalog.get('/api/players')
    assert response.status_code == 200
    data = response.get_json()
    assert data['teams'] == ['BOS', 'LAL', 'NYK']
    assert data['total'] == 6
    assert data['players'][0]['jersey_number'] == '00'
    assert data['players'][1]['jersey_number'] is None
    assert catalog.get('/api/players/1').get_json()['jersey_number'] == '00'
    assert [(p['full_name'], p['clips'], p['games']) for p in data['players']] == [
        ('Alpha', 2, 1), ('Bravo', 0, 0), ('Charlie', 0, 0),
        ('Delta', 0, 0), ('Echo', 2, 1), ('Foxtrot', 1, 1)]
    assert data['players'][2]['team'] == 'WES'
    assert catalog.get('/api/players?q=Charlie').get_json()['players'][0]['team'] == 'WES'


def test_team_and_search_include_players_without_clips(catalog):
    data = catalog.get('/api/players?team=NYK&q=brav').get_json()
    assert data['total'] == 1
    assert data['players'][0]['full_name'] == 'Bravo'
    assert data['players'][0]['clips'] == 0
    empty = catalog.get('/api/players?team=LAL').get_json()
    assert empty['players'] == []
    assert empty['total'] == 0
    assert empty['teams'] == ['BOS', 'LAL', 'NYK']


def test_pagination_accepts_zero_clip_cursor(catalog, monkeypatch):
    monkeypatch.setattr(players, 'CLIP_PAGE', 1)
    cursor = None
    names = []
    for _ in range(6):
        page = catalog.get('/api/players' if cursor is None else f'/api/players?cursor={cursor}').get_json()
        names.append(page['players'][0]['full_name'])
        cursor = page['cursor']
    assert names == ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot']
    assert cursor is None


def test_team_filter_sorts_by_clips_then_name(catalog, monkeypatch):
    monkeypatch.setattr(players, 'CLIP_PAGE', 1)
    cursor = None
    names = []
    for _ in range(4):
        url = '/api/players?team=BOS' if cursor is None else f'/api/players?team=BOS&cursor={cursor}'
        page = catalog.get(url).get_json()
        names.append(page['players'][0]['full_name'])
        cursor = page['cursor']
    assert names == ['Alpha', 'Echo', 'Foxtrot', 'Delta']
    assert cursor is None


def test_league_tabs_scope_rosters_and_team_filters(catalog):
    nba = catalog.get('/api/players?league_id=00').get_json()
    assert nba['teams'] == ['BOS', 'LAL', 'NYK']
    assert 'Charlie' not in [p['full_name'] for p in nba['players']]
    g = catalog.get('/api/players?league_id=20&team=WES').get_json()
    assert g['teams'] == ['WES']
    assert [(p['full_name'], p['team']) for p in g['players']] == [
        ('Alpha', 'WES'), ('Charlie', 'WES')]
    assert catalog.get('/api/players/1?league_id=20').get_json()['team'] == 'WES'
    assert catalog.get('/api/players/1').get_json()['team'] == 'BOS'
    assert catalog.get('/api/players?league_id=20&team=BOS').get_json()['total'] == 0


@pytest.mark.parametrize('catalog', ["""
    UPDATE players SET team_id = NULL WHERE id = 5;
    INSERT INTO games VALUES (2, '2025-26', '20');
    INSERT INTO clips VALUES (12, 2);
    INSERT INTO clip_players VALUES (2, 12);
    UPDATE teams SET city = 'Boston', name = 'Celtics' WHERE id = 1;
    INSERT INTO teams (id, abbr, league_id, city, name) VALUES (5, 'BOS', '20', 'Maine', 'Celtics');
"""], indirect=True)
def test_archived_players_and_league_specific_team_names(catalog):
    def search(league, name, team=''):
        return catalog.get(f'/api/players?league_id={league}&q={name}&team={team}').get_json()

    nba = search('00', 'Echo')
    assert [(p['full_name'], p['team']) for p in nba['players']] == [('Echo', '')]
    assert search('00', 'Echo', 'BOS')['total'] == 0
    assert search('20', 'Echo')['total'] == 0
    g = search('20', 'Bravo')
    assert [(p['full_name'], p['team']) for p in g['players']] == [('Bravo', '')]
    assert catalog.get('/api/players/2?league_id=20').get_json()['team'] == ''
    assert search('20', 'Bravo', 'BOS')['total'] == 0
    assert nba['team_names']['BOS'] == 'Boston Celtics'
    assert g['team_names']['BOS'] == 'Maine Celtics'
