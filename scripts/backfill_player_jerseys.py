"""Preview or refresh jersey numbers for each player's primary team."""
import argparse
from collections import Counter, defaultdict
import os
import re
import unicodedata

from dotenv import load_dotenv
from nba_api.stats.endpoints.playerindex import PlayerIndex
import psycopg


def name_key(name):
    name = re.sub(r'\s+(?:jr\.?|sr\.?|ii|iii|iv)$', '', name, flags=re.I)
    if name == 'Ron Holland':
        name = 'Ronald Holland'
    return re.sub('[^a-z0-9]', '', unicodedata.normalize('NFKD', name.casefold()))


def match_players(players, indexes):
    by_id = defaultdict(list)
    by_name = defaultdict(list)
    for league, rows in indexes.items():
        for row in rows:
            team = row['TEAM_ABBREVIATION']
            name = name_key(row['PLAYER_FIRST_NAME'] + ' ' + row['PLAYER_LAST_NAME'])
            by_id[league, team, row['PERSON_ID']].append(row)
            by_name[league, team, name].append(row)

    aliases = {'BRK': 'BKN', 'CHO': 'CHA', 'PHO': 'PHX'}
    players = [(pid, person, name, league, aliases.get(team, team) if league == '00' else team)
               for pid, person, name, league, team in players]
    names = Counter((league, team, name_key(name)) for _, _, name, league, team in players)
    for player_id, person_id, name, league, team in players:
        key = league, team, name_key(name)
        if person_id is not None:
            candidates = by_id[league, team, person_id]
        elif names[key] == 1:
            candidates = by_name[key]
        else:
            candidates = []
        if len(candidates) == 1:
            number = str(candidates[0]['JERSEY_NUMBER']).strip()
            if re.fullmatch('[0-9]{1,2}', number):
                yield player_id, number
                continue
        print('Skipped', league, team, name)


def main():
    load_dotenv()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--season', default=os.getenv('NBA_SEASON'))
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    if not args.season:
        parser.error('Set NBA_SEASON or supply --season')
    indexes = {league: PlayerIndex(league_id=league, season=args.season)
               .get_normalized_dict()['PlayerIndex'] for league in ('00', '20')}
    with psycopg.connect(os.environ['DATABASE_URL']) as conn:
        players = conn.execute("""
            SELECT p.id, p.nba_person_id, p.full_name, t.league_id, t.abbr
            FROM players p JOIN teams t ON t.id = p.team_id
        """).fetchall()
        matches = list(match_players(players, indexes))
        print(f'{args.season}: matched {len(matches)} of {len(players)} players with teams')
        if args.apply and matches:
            ids, numbers = zip(*matches)
            result = conn.execute("""
                UPDATE players p SET jersey_number = src.number
                FROM unnest(%s::bigint[], %s::text[]) AS src(id, number)
                WHERE p.id = src.id AND p.jersey_number IS DISTINCT FROM src.number
            """, (list(ids), list(numbers)))
            print(f'Updated {result.rowcount} players')


if __name__ == '__main__':
    main()
