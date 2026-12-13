"""Time FFmpeg's remote reads and MP4 finalization without logging signed URLs."""
import argparse
import hashlib
from pathlib import Path
import random
import re
import statistics
import subprocess
import sys
import tempfile
from time import perf_counter
from threading import Timer

from dotenv import load_dotenv
from sqlalchemy import text

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "api"))
from generate_clips import CUT_TIMEOUT_S, _ffmpeg_command
from routes.engine import connect
from services.storage import presign_get_url

OPTIONS = {
    "baseline": [],
    "less_analysis": ["-probesize", "65536", "-analyzeduration", "100000"],
    "minimal_analysis": ["-probesize", "32768", "-analyzeduration", "1"],
    "persistent_http": ["-multiple_requests", "1"],
    "skip_analysis": ["-nofind_stream_info"],
}


def measure(command):
    # Only emit known markers. FFmpeg trace output contains signed credentials.
    marks = []
    start = perf_counter()
    with subprocess.Popen(command, stderr=subprocess.PIPE, stdout=subprocess.DEVNULL) as proc:
        timer = Timer(CUT_TIMEOUT_S, proc.kill)
        timer.start()
        try:
            for line in proc.stderr:
                offset = re.search(rb"Range: bytes=(\d+)-", line)
                label = None
                if offset:
                    label = "GET@" + offset[1].decode()
                elif b"HTTP/1.1 206" in line:
                    label = "response"
                elif b"Starting connection attempt" in line:
                    label = "connect"
                elif b"Before avformat_find_stream_info" in line:
                    label = "inspect"
                elif b"After avformat_find_stream_info" in line:
                    label = "inspected"
                elif b"Starting second pass" in line:
                    label = "faststart"
                elif b"Output #0," in line:
                    label = "output"
                if label:
                    marks.append(f"{label}={round((perf_counter()-start)*1000)}")
            if proc.wait():
                raise RuntimeError("FFmpeg failed or timed out")
        finally:
            timer.cancel()
    return round((perf_counter() - start) * 1000), marks


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("clips", type=int, nargs="+")
    parser.add_argument("--compare", action="store_true", help="Also test alternative input options")
    args = parser.parse_args()
    load_dotenv(ROOT / ".env")
    session, error = connect()
    if error:
        raise RuntimeError("Database unavailable")
    with session:
        rows = session.execute(text("""
            SELECT c.id, c.video_start_s, c.video_end_s, g.s3_key, g.video_codec, g.audio_codec
            FROM clips c JOIN games g ON c.game_id=g.id WHERE c.id = ANY(:ids)
        """), {"ids": args.clips}).all()
    if len(rows) != len(set(args.clips)):
        raise ValueError("Unknown clip ID")
    names = list(OPTIONS) if args.compare else ["baseline"]
    times = {name: [] for name in names}
    rng = random.Random(14)
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "clip.mp4"
        for clip, start, end, key, video, audio in rows:
            if not video or not 0 < end - start <= 120:
                raise ValueError(f"Missing codecs or invalid window for clip {clip}")
            source = presign_get_url(key)
            hashes = set()
            rng.shuffle(names)
            for name in names:
                cmd = _ffmpeg_command(source, float(start), float(end), str(path), codecs=(video, audio))
                cmd[1:1] = ["-loglevel", "trace", *OPTIONS[name]]
                elapsed, marks = measure(cmd)
                times[name].append(elapsed)
                hashes.add(hashlib.sha256(path.read_bytes()).digest())
                print(clip, name, path.stat().st_size, "bytes", *marks, f"total={elapsed} ms", flush=True)
            if len(hashes) != 1:
                raise RuntimeError(f"Output differs for clip {clip}")
    for name, values in times.items():
        print(name, "median ms", statistics.median(values))


if __name__ == "__main__":
    main()
