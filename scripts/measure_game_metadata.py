"""Inventory container indexes with bounded S3 range reads. No media is saved."""

import argparse
import re
import subprocess
import csv
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys

import boto3
from dotenv import load_dotenv
from sqlalchemy import text

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "api"))
from routes.engine import connect
from services.storage import presign_get_url


class Reader:
    def __init__(self, client, key):
        self.client, self.key = client, key
        self.blocks = {}
        self.size = client.head_object(Bucket=os.environ["S3_BUCKET"], Key=key)[
            "ContentLength"
        ]

    def read(self, pos, n):
        if not 0 <= pos <= pos + n <= self.size or n > 1048576:
            raise ValueError("invalid metadata range")
        result = bytearray()
        while len(result) < n:
            start = pos // 16384 * 16384
            if start not in self.blocks:
                if len(self.blocks) >= 64:
                    raise ValueError("metadata scan exceeded 1 MiB")
                response = self.client.get_object(
                    Bucket=os.environ["S3_BUCKET"],
                    Key=self.key,
                    Range=f"bytes={start}-{start+16383}",
                )
                self.blocks[start] = response["Body"].read()
            part = self.blocks[start][pos - start : pos - start + n - len(result)]
            if not part:
                raise ValueError("short range")
            result.extend(part)
            pos += len(part)
        return bytes(result)


def mp4(r):
    pos = 0
    indexes = []
    first_media = None
    while pos < r.size:
        header = r.read(pos, 8)
        length = int.from_bytes(header[:4], "big")
        kind = header[4:]
        width = 8
        if length == 1:
            length = int.from_bytes(r.read(pos + 8, 8), "big")
            width = 16
        elif not length:
            length = r.size - pos
        if length < width or pos + length > r.size:
            raise ValueError("invalid MP4 box")
        if kind == b"moov":
            indexes.append((pos, pos + length))
        if kind == b"mdat" and first_media is None:
            first_media = pos + width
        pos += length
    if len(indexes) != 1 or first_media is None:
        raise ValueError("expected one moov and media")
    return first_media, indexes


def vint(r, pos, keep=False):
    first = r.read(pos, 1)[0]
    width = 9 - first.bit_length()
    if width > 8:
        raise ValueError("invalid EBML integer")
    value = int.from_bytes(r.read(pos, width), "big")
    return (value if keep else value & ((1 << (7 * width)) - 1)), pos + width


def element(r, pos):
    kind, p = vint(r, pos, True)
    size, data = vint(r, p)
    return kind, data, data + size


def children(r, pos, end):
    while pos < end:
        kind, data, stop = element(r, pos)
        if stop > end:
            raise ValueError("invalid EBML child")
        yield kind, data, stop
        pos = stop


def mkv(r):
    _, _, pos = element(r, 0)
    kind, base, end = element(r, pos)
    if kind != 0x18538067:
        raise ValueError("missing Segment")
    pending = [base]
    pos = base
    while pos < min(end, r.size):
        kind, _, stop = element(r, pos)
        if kind == 0x1F43B675:  # first Cluster
            break
        pending.append(pos)
        pos = stop
    else:
        raise ValueError("missing Cluster")
    seen, indexes = set(), []
    while pending:
        offset = pending.pop()
        if offset in seen:
            continue
        seen.add(offset)
        kind, data, stop = element(r, offset)
        if kind in (0x114D9B74, 0x1549A966, 0x1654AE6B, 0x1C53BB6B):
            indexes.append((offset, stop))  # SeekHead, Info, Tracks, Cues
        if kind == 0x114D9B74:
            for tag, a, b in children(r, data, stop):
                if tag != 0x4DBB:
                    continue
                fields = {
                    k: int.from_bytes(r.read(i, j - i), "big")
                    for k, i, j in children(r, a, b)
                }
                if fields[0x53AB] in (0x114D9B74, 0x1549A966, 0x1654AE6B, 0x1C53BB6B):
                    pending.append(base + fields[0x53AC])
    if not any(element(r, a)[0] == 0x1C53BB6B for a, _ in indexes):
        raise ValueError("no indexed Cues")
    return pos, sorted(indexes)


def covered(ranges, block, size):
    total = last = 0
    for a, b in sorted(ranges):
        start = a // block * block
        stop = min(size, (b + block - 1) // block * block)
        total += max(0, stop - max(start, last))
        last = max(last, stop)
    return total


def startup_bytes(key):
    """Measure contiguous startup reads on the installed FFprobe build."""
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "debug",
            "-seekable",
            "1",
            "-show_streams",
            presign_get_url(key),
        ],
        capture_output=True,
        timeout=30,
    )
    # Never print diagnostic output containing signed URLs.
    log = result.stderr.decode(errors="replace")
    stats = re.findall(
        r"After avformat_find_stream_info\(\) pos: .*?bytes read:(\d+) seeks:(\d+)", log
    )
    offsets = re.findall(r"Range: bytes=(\d+)-", log)
    if result.returncode or not stats or stats[-1][1] != "0" or offsets != ["0"]:
        raise ValueError("Could not verify a contiguous startup read")
    return int(stats[-1][0])


def inspect(client, row, probe):
    game, key = row
    r = Reader(client, key)
    fmt = "mkv" if r.read(0, 4) == bytes.fromhex("1a45dfa3") else "mp4"
    prefix, indexes = (mkv if fmt == "mkv" else mp4)(r)
    ranges = [(0, prefix), *indexes]
    record = [
        game,
        fmt,
        r.size,
        sum(b - a for a, b in indexes),
        prefix,
        covered(ranges, 1, r.size),
        covered(ranges, 65536, r.size),
        " ".join(f"{a}-{b-1}" for a, b in indexes),
    ]
    if probe:
        record.append(startup_bytes(key))
    return record


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--probe",
        action="store_true",
        help="Also open each remote film with FFprobe to measure contiguous startup reads",
    )
    args = parser.parse_args()
    load_dotenv(ROOT / ".env")
    session, error = connect()
    if error:
        raise RuntimeError("Database unavailable")
    with session:
        rows = session.execute(
            text("SELECT id,s3_key FROM games WHERE s3_key <> '' ORDER BY id")
        ).all()
    client = boto3.client(
        "s3", region_name=os.getenv("AWS_REGION") or os.getenv("AWS_DEFAULT_REGION")
    )
    writer = csv.writer(sys.stdout)
    writer.writerow(
        [
            "game",
            "format",
            "film_bytes",
            "index_boxes_bytes",
            "prefix_bytes",
            "metadata_bytes",
            "aligned_64k_bytes",
            "index_ranges_inclusive",
        ]
        + (["startup_bytes"] if args.probe else [])
    )
    with ThreadPoolExecutor(max_workers=5) as pool:
        for record in pool.map(lambda row: inspect(client, row, args.probe), rows):
            writer.writerow(record)
            sys.stdout.flush()


if __name__ == "__main__":
    main()
