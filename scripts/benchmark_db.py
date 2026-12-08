"""Compare warm read-only route timings against the original sequential setup."""
from math import ceil
from pathlib import Path
from statistics import median
import sys
from tempfile import TemporaryDirectory
from time import perf_counter
from unittest.mock import patch

from dotenv import load_dotenv
from sqlalchemy import event, text

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "api"))
from eye_test import create_app
from routes import engine, players, teams


def sequential():
    session = engine.open_session()
    session.execute(text("SET TRANSACTION READ ONLY"))
    session.execute(text("SET LOCAL statement_timeout = '8s'"))
    return session, None


def compare(module, route, args):
    samples = {sequential: [], engine.connect: []}
    for i, params in enumerate([args[0], *args]):
        results = []
        # Alternate order to reduce bias from changes in network latency.
        for connect in (samples if i % 2 else reversed(samples)):
            with patch.object(module, "connect", connect):
                start = perf_counter()
                response = route(*params)
                elapsed = (perf_counter() - start) * 1000
                if i:
                    samples[connect].append(elapsed)
                if isinstance(response, tuple):
                    raise RuntimeError(f"{route.__name__} failed: {response[1]}")
                results.append(response.get_json() if hasattr(response, "get_json") else response)
        if results[0] != results[1]:
            raise RuntimeError(f"{route.__name__} returned different results")
    for fn, values in samples.items():
        p95 = sorted(values)[ceil(.95 * len(values)) - 1]
        print(route.__name__, fn.__name__, len(values), f"median {median(values):.1f} ms, p95 {p95:.1f} ms", flush=True)


def lookup_only(row, clip_id, started):
    if row is None:
        raise RuntimeError("Missing clip")
    return list(row)


def main():
    load_dotenv(ROOT / ".env")
    with TemporaryDirectory() as tmp:
        app = create_app(dict(TESTING=True, REDIS_URL="", RATE_LIMIT_PATH=tmp + "/limits"))
        with app.test_request_context("/"):
            session, error = engine.connect()
            if error:
                raise RuntimeError("Database unavailable")
            with session:
                rows = session.execute(text("""
                    SELECT cp.player_id, cp.clip_id, g.home_team_id, g.id
                    FROM clip_players cp JOIN clips c ON c.id = cp.clip_id
                    JOIN games g ON g.id = c.game_id ORDER BY cp.clip_id DESC LIMIT 25
                """)).all()
            if not rows:
                raise RuntimeError("No clips to benchmark")
            opened = []
            event.listen(engine.engine, "connect", lambda *_: opened.append(1))
            # Stop before signing, cutting or sending video.
            with patch.object(players, "serve_clip_row", lookup_only), patch.object(teams, "serve_clip_row", lookup_only):
                compare(players, players.serve_player_clip, [(p, c) for p, c, _, _ in rows])
                compare(teams, teams.serve_game_clip, [(t, g, c) for _, c, t, g in rows])
            compare(teams, teams.list_teams, [()] * len(rows))
            compare(players, players.list_players, [()] * len(rows))
            compare(players, players.list_player_clips, [(r[0],) for r in rows])
            print("New physical connections after initial checkout:", len(opened))


if __name__ == "__main__":
    main()
