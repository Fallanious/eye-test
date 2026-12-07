"""Apply the codec migration and inspect remote films once per game."""
import argparse
import os
from pathlib import Path
import sys

import psycopg
from dotenv import load_dotenv

from persist_matcher_clips import assert_persist_ready, direct_database_url

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "api"))
from generate_clips import probe_codecs
from services.storage import presign_get_url


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", required=True)
    parser.add_argument("--refresh", action="store_true", help="Recheck previously inspected games too")
    args = parser.parse_args()
    load_dotenv(ROOT / ".env")
    params = assert_persist_ready(direct_database_url(os.environ["DATABASE_URL"]))
    failures = 0
    with psycopg.connect(**params, autocommit=True) as conn:
        conn.execute((ROOT / "migrations/002_game_codecs.sql").read_text())
        games = conn.execute("""
            SELECT id, s3_key FROM games WHERE s3_key <> ''
              AND (video_codec IS NULL OR %s) ORDER BY id
        """, (args.refresh,)).fetchall()
        for game, key in games:
            try:
                video, audio = probe_codecs(presign_get_url(key))
                if not video:
                    raise ValueError("missing video")
            except Exception as exc:
                # Subprocess exceptions may include the signed URL.
                print(game, "probe failed", type(exc).__name__, flush=True)
                failures += 1
                continue
            result = conn.execute("""
                UPDATE games SET video_codec = %s, audio_codec = %s
                WHERE id = %s AND s3_key = %s AND (video_codec IS NULL OR %s)
            """, (video, audio, game, key, args.refresh))
            if result.rowcount != 1:
                failures += 1
                print(game, "changed during probe, rerun")
            else:
                print(game, video, audio, flush=True)
        print(len(games), "selected,", failures, "failed")
    return int(bool(failures))


if __name__ == "__main__":
    sys.exit(main())
