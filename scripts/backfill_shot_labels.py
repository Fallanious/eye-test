"""Preview missing shot labels in DATABASE_URL. Pass --apply to fill them atomically."""
import argparse
import os
import sys
from collections import Counter
from pathlib import Path

import psycopg
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "api"))
from utils.labels import extract_attributes


def backfill(conn, apply=False):
    changes = []
    counts = Counter()
    rows = conn.execute("""
        SELECT id, description, shot_subtype, outcome FROM clips
        WHERE shot_subtype IS NULL OR outcome IS NULL
    """)
    for clip_id, description, subtype, outcome in rows:
        attrs = extract_attributes(description)
        new_type = attrs["shot_subtype"] if subtype is None else None
        new_result = attrs["outcome"] if outcome is None else None
        if new_type or new_result:
            changes.append((clip_id, description, new_type, new_result))
            counts[(new_type, new_result)] += 1
    print(f"{len(changes)} clips to update", counts)
    if not apply or not changes:
        return len(changes)

    conn.execute("""CREATE TEMP TABLE shot_updates (
        id bigint PRIMARY KEY, description text, subtype text, result text
    ) ON COMMIT DROP""")
    with conn.cursor().copy("COPY shot_updates FROM STDIN") as stream:
        for row in changes:
            stream.write_row(row)
    updated = conn.execute("""
        UPDATE clips c SET shot_subtype = coalesce(c.shot_subtype, u.subtype),
                           outcome = coalesce(c.outcome, u.result)
        FROM shot_updates u
        WHERE c.id = u.id AND c.description = u.description
          AND (u.subtype IS NULL OR c.shot_subtype IS NULL)
          AND (u.result IS NULL OR c.outcome IS NULL)
    """)
    if updated.rowcount != len(changes):
        raise RuntimeError("Clips changed during backfill, rolling back")
    return updated.rowcount


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    load_dotenv(ROOT / ".env")
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=10) as db:
        db.read_only = not args.apply
        backfill(db, args.apply)
    if args.apply:
        print("Committed")
