from backfill_player_jerseys import match_players


def test_primary_team_and_league_with_id_or_unique_name():
    rows = [
        (1, 10, 'Different spelling', '00', 'BRK'),
        (2, None, 'A.J. Pérez Jr.', '00', 'CHO'),
        (3, 99, 'Joe Doe', '00', 'BKN'),
        (4, 10, 'Traded', '00', 'BOS'),
        (5, 10, 'Other league', '20', 'BKN'),
    ]
    indexes = {'00': [
        dict(PERSON_ID=10, TEAM_ABBREVIATION='BKN', PLAYER_FIRST_NAME='Joe',
             PLAYER_LAST_NAME='Doe', JERSEY_NUMBER='00'),
        dict(PERSON_ID=11, TEAM_ABBREVIATION='CHA', PLAYER_FIRST_NAME='AJ',
             PLAYER_LAST_NAME='Perez', JERSEY_NUMBER=0),
    ]}
    assert list(match_players(rows, indexes)) == [(1, '00'), (2, '0')]
    indexes['00'].append(dict(indexes['00'][1], PERSON_ID=12))
    indexes['00'][0]['JERSEY_NUMBER'] = None
    assert list(match_players(rows, indexes)) == []
