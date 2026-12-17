# Eye Test

Standalone React/TypeScript player browser and Python API, extracted from CLIP's Players tab. Searches players, filters teams and play roles, paginates clips, and streams a bounded cut of the game film from S3. Uses the existing Neon schema (`players`, `teams`, `games`, `clips`, `clip_players`). No upload, job, or processing routes are exposed.

## Layout

- `frontend/`: the complete Eye Test React app and npm lockfile.
- `api/eye_test.py`: independent Flask app, read-only database access and public limits.
- `api/routes/players.py`: player search, clip metadata and playback.
- `api/generate_clips.py`, `api/services/`, `api/utils/`: local playback and labeling dependencies; no imports from CLIP.
- `scripts/`: imported matcher/persistence and attribute-backfill tools that populate player clips, plus launch/check scripts. These administrative tools are not included in the cloud image.
- `tests/unit/`: imported player, playback, public boundary, role, season, matcher provenance and persistence-guard tests, plus playback API regression coverage.
- `tests/db/`: original isolated PostgreSQL persistence tests and schema fixture.
- `tests/integration/`: actual Redis concurrency and failure tests.

The original operational uploader/downloader remains in CLIP. Shared processing helpers remain there because CLIP still uses them; Eye Test owns independent copies of everything it needs. No secret files, media, database contents, dependency symlinks or virtual environments were imported.

## Local development

Requires Python 3.10+, Node 22+, ffmpeg and ffprobe.

```sh
python3.10 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
npm --prefix frontend ci
cp .env.example .env
# Fill in the same Neon database and S3 bucket used by CLIP.
.venv/bin/python api/eye_test.py
```

In another terminal run `npm --prefix frontend run dev`. The UI is at http://localhost:5174 and proxies `/api` to port 5009. Credentials stay on the API; use your normal boto3 AWS profile locally. Keep `REDIS_URL` empty for local SQLite limits or point it at Redis.

```sh
bash scripts/check.sh
# Requires local PostgreSQL binaries (initdb, pg_ctl, psql); never connects to Neon:
.venv/bin/python -m pytest tests/db -q
```

Redis integration tests require `redis-server` (otherwise explicitly skipped). The tests create isolated local Redis and PostgreSQL instances. Unit tests need neither live Neon nor S3.

## Cloud deployment

```sh
docker build -t eyetest .
docker run --rm --env-file .env -p 8080:8080 eyetest
```

The image installs ffmpeg and starts Gunicorn as a non-root user. It serves the API on `PORT` (default 8080). Host the React app separately (Cloudflare or S3/CloudFront). Build it with `VITE_API_BASE` set to the API origin, and set `EYE_TEST_ALLOWED_ORIGINS` to that UI origin. `/healthz` is a process liveness endpoint, not a database readiness check. Without Docker, build the frontend and run `bash scripts/serve.sh`; that local process also serves `frontend/dist` when the build is present.

Configure these in the hosting service's secret/environment settings:

- `DATABASE_URL`: the existing Neon pooled URL, ideally with a SELECT-only role. Requests also enforce read-only transactions and an 8-second SQL timeout.
- `S3_BUCKET`, `AWS_REGION`: existing game storage. Assign an IAM role with `s3:GetObject` for the game-film prefix, or supply AWS credentials through your host's secret manager.
- `REDIS_URL`: **required for shared limits across multiple cloud replicas**, including TLS via `rediss://` where needed. Every replica must use the same Redis. Redis failure rejects API requests with 503 rather than bypassing limits. Empty uses SQLite, suitable only for one instance.
- `EYE_TEST_TRUSTED_PROXY_HOPS`: exact number of trusted forwarding proxies. Default 0 ignores forwarded client IPs. If enabled, restrict origin access to those proxies.
- `EYE_TEST_BROWSE_PER_MINUTE`, `EYE_TEST_PLAYBACK_PER_MINUTE`, `EYE_TEST_GLOBAL_PLAYBACK_PER_MINUTE`: defaults 120, 10 and 30. Limits use fixed minute windows; 429 responses include `Retry-After`.
- `PORT`, `WEB_CONCURRENCY`: default 8080 and 2 workers. Each playback can run ffprobe and ffmpeg; size CPU and worker count accordingly. Gunicorn timeout is 240 seconds; configure the ingress timeout to accommodate playback.

Playback still cuts on demand (maximum 120 seconds of film). This container needs a service that supports long requests, subprocesses and writable temporary storage. Rate limiting protects admission but does not replace CPU capacity planning or pre-generated media/CDN caching. No cloud resources are created by this repository.

## Administrative player-data scripts

Use the development dependencies and `PYTHONPATH=api:scripts`, for example:

```sh
PYTHONPATH=api:scripts .venv/bin/python scripts/backfill_clip_attributes.py --help
PYTHONPATH=api:scripts .venv/bin/python scripts/match_play_timestamps.py --help
```

Persistence retains CLIP's DEV/test target guards and source-provenance checks. These tools use `DATABASE_URL` and `APP_ENV`, separately from the public API's read-only URL. They are not a production migration mechanism; the existing Neon schema is reused without mutation by the API.

### Measuring clip startup

Server diagnostics default to off. Set `EYE_TEST_CLIP_TIMING=1` and restart the API
to allow them. Anyone who requests `clipTiming=1` can see timings while enabled.
Only those requests emit diagnostic headers and logs and use `Cache-Control: no-store`.
Normal playback keeps its usual cache policy. Browser-only measurements work even
when server diagnostics are disabled.

Open the app with `?clipTiming=1` (or append `&clipTiming=1`), open DevTools Console,
and filter for `[clip]`. The setting lasts for the tab. Reload with `?clipTiming=0`
to disable it. Play several clips from different games. Use ordinary playback for cache tests. Compare median and p95 startup.

- **First frame** measures expected presentation using the browser video frame callback
  where supported. The click baseline is the most recent click within 1.5 seconds
  before loadstart. Ignore it for autoplay, unrelated clicks or delayed navigation.
  Data ready measures decoded availability and can precede playback.
- **Request** appears when resource timing becomes available. Match by path and
  page-relative timestamp. One playback can issue multiple range requests. Receive
  time can overlap playback. Zero transfer bytes can indicate caching or restricted
  timing visibility. Check Network for cached, partial or canceled requests.
- **Server-Timing** in Network and matching `clip_timing` JSON server logs share a
  trace ID for each successful origin response. Diagnostic responses bypass storage.
  All durations are milliseconds. Server includes database connection and lookup (db),
  URL signing (sign), ffprobe (probe), FFmpeg (ffmpeg), and response setup.
  Both media processes include remote storage reads. Mode indicates copy or encode.
  Bytes is the full MP4 size. Subtract server from uncached time to first byte to
  estimate remaining overhead including browser scheduling, network, proxies and
  worker queueing. Do not add server to its component durations.

### Game codecs

Apply `migrations/002_game_codecs.sql` before deploying playback or running the
updated CLIP uploader. For the configured development database, run
`.venv/bin/python scripts/backfill_game_codecs.py --apply`. This applies the
migration and probes missing games via signed S3 URLs without saving source films.
Reruns skip populated rows. Use `--refresh` to recheck all films after replacements
made outside the uploader.

The CLIP uploader saves the first video and audio codec names on upload or replacement.
A known video codec with null audio means silent film. Playback uses these fields
and reports zero probe time. Missing video metadata falls back to the original
remote probe until backfilled. Playback sessions remain read-only.

### Database request latency

The shared read-only session uses Psycopg pipelines and the existing SQLAlchemy
pool. Each buffered query sends BEGIN READ ONLY, the local eight-second timeout,
the parameterized query and ROLLBACK together. Each query has its own transaction.
Routes with dependent queries still need a round trip for each result. Use a
separate session for work requiring a transaction across statements or bulk writes.

Run `.venv/bin/python scripts/benchmark_db.py` with `DATABASE_URL_SQLALCHEMY`
configured and a populated database. It alternates the previous sequential setup
and the current implementation, checks matching results, and reports warm median
and p95 times. Playback measurements stop before S3 signing and video extraction.
Run from the API hosting region to estimate deployed latency.

### Measuring remote clip extraction

Run `.venv/bin/python scripts/benchmark_clip_cut.py 50029 50404` with existing
clip IDs, database access, S3 credentials and FFmpeg. Run it near the deployed
API to capture representative storage latency. It reads the original film by
HTTP range and writes only temporary clips. Times are cumulative milliseconds
from launching FFmpeg. GET offsets are bytes. Trace markers vary by FFmpeg build.
The interval before the second GET includes opening the container and reading
its index. The interval after faststart includes MP4 finalization and process exit.

Add `--compare` to test four input options in randomized order and verify that
the resulting files match the baseline byte for byte. This performs five cuts
per clip and uses S3 bandwidth. No playback settings change.

### G League game and roster imports

The shared database uses league `00` for NBA games and `20` for G League
games. Apply migrations 003 and 004 once, in order. CLIP's downloader takes
`--league-id 20 --game-id 2052600082`; that official ID names the film and
the nba_api play-by-play JSON, and identifies the game on repeat uploads.

Run `python src/import_g_league_rosters.py --apply` from CLIP to refresh current
G League assignments. Without `--apply` it previews the database changes.
Players share one identity across leagues. `nba_person_id` identifies the
person in NBA Stats, and `g_league_team_id` records their current G League
assignment. The importer preserves existing NBA team assignments and clip links.

## Player jersey numbers

Apply `migrations/005_player_jersey_number.sql` before deploying the API. With
the development dependencies installed and `DATABASE_URL` and `NBA_SEASON`
configured, preview and then refresh the primary-team numbers.

```sh
.venv/bin/python scripts/backfill_player_jerseys.py
.venv/bin/python scripts/backfill_player_jerseys.py --apply
```

The script requests one nba_api PlayerIndex per league (NBA and G League).
It matches within the primary team by NBA person ID, falling back to a unique
normalized name only when the database ID is missing. Skipped players retain
their existing values. Run again after roster changes. The player list and
detail APIs return `jersey_number` as nullable text so `0` and `00` stay distinct.
A two-way player has one primary-team number even in the affiliate view.
