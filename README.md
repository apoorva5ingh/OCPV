# OCPV — media downloader

Created by Apoorva Deep Singh. A one-page Next.js App Router + TypeScript + Tailwind CSS frontend served by an Express TypeScript custom server. yt-dlp extracts authorized media; ffmpeg merges compatible MP4 streams or encodes MP3. No account or database required. Built for a single Linux instance. Do not deploy publicly until the launch checklist below is completed.

## Important authorization requirements

Only download content you have the right to download **and** that the platform authorizes you to obtain, or where applicable law permits it. YouTube's [Terms of Service](https://www.youtube.com/t/terms) restrict downloading. Ownership, a Creative Commons license, or a checkbox alone does not establish authorization under platform terms. A public service may need prior written platform permission. Do not bypass sign-in, age, geographic, DRM or other access restrictions. OCPV provides no cookies, authentication bypass, proxies or DRM workarounds. For restricted deployments set `REQUIRE_ALLOWLIST=true` and approve only documented authorized video/channel IDs. Review the policies with qualified counsel in your jurisdiction; a DMCA policy alone does not create safe-harbor eligibility.

## Requirements and quick start

Linux (recommended) or macOS, Node.js 22.13+ (prefer a supported LTS), npm, Python 3 and ffmpeg/ffprobe. Node is also yt-dlp's JavaScript runtime. Docker is easiest; both the app and the extractor are included in the Dockerfile. Use a dedicated work volume and non-root service user.

### Docker (recommended)

```sh
cp .env.example .env
# Edit .env for deployment; defaults work for local HTTP.
docker compose up --build -d
docker compose logs -f ocpv
```

Visit http://localhost:3000. Check `curl -fsS http://localhost:3000/healthz`. To stop: `docker compose down`. To run tests: `docker compose run --rm --no-deps ocpv npm test`. Docker Compose binds to 127.0.0.1 intentionally; use Nginx for public access. The named volume stores only working files. A shared volume between multiple app processes is unsupported because each process tracks its own active jobs.

### Local developer setup

Ubuntu/Debian:

```sh
sudo apt update
sudo apt install -y python3 python3-venv ffmpeg
python3 -m venv "$HOME/.venvs/ocpv"
"$HOME/.venvs/ocpv/bin/pip" install -U 'yt-dlp[default]'
export PATH="$HOME/.venvs/ocpv/bin:$PATH"
node --version
ffmpeg -version
yt-dlp --version
cp .env.example .env
npm install
npm run dev
```

On Arch/Garuda: `sudo pacman -S --needed python ffmpeg nodejs npm`, then use the same virtual environment and npm commands. Keep the Python environment outside the repository. On macOS, install Node, Python and ffmpeg via Homebrew. Native Windows is not the recommended production environment because process-tree termination differs; use Docker Desktop or WSL2.

Production locally: `npm run typecheck && npm test && npm run build && npm start`. The custom server uses `tsx` in both dev and production. Do not use `next start`, a static export, or Next standalone mode; these would omit Express routes. Commit the generated `package-lock.json` after the first successful `npm install`, then use `npm ci` and review dependency updates. The delivered package does not include a lockfile because registry access was unavailable during creation.

## API

Same-origin requests are the intended workflow. Every request is validated, canonicalized to a single video ID, bounded by the queue and rate limit, and checks the applicable policy. Download requests independently revalidate metadata and check policy again before transfer. Consent is explicit and not an authorization proof.

`POST /api/info` JSON body: `{ "url": "<authorized YouTube watch URL>", "rights": true }`. Returns `{id,title,channel,duration,thumbnail,formats}`; duration is in seconds; format objects contain `id`, `kind`, `label`, `extension`.

`GET /api/download?url=<encoded URL>&format=mp4-720&rights=1`. Allowed formats: `mp4-360`, `mp4-720`, `mp4-1080`, `mp4-1440`, `mp4-2160`, `mp3-128`, `mp3-192`, `mp3-320`. A compatible source format must be available. Success returns a streamed attachment with Content-Length and sanitized Content-Disposition. There is no byte-range or resume support. `GET /healthz` is a liveness endpoint, not an upstream connectivity check.

Error body: `{ "code": "INVALID_URL", "error": "Enter a valid single YouTube video link." }`. Other statuses include 403 (restricted/origin/policy), 404 (unavailable), 409 (format changed), 413 (size), 422 (duration or unsupported video), 429 (rate limit), 451 (blocklist), 502 (upstream or preparation failure), 503 (busy), 504 (timeout). A failure after streaming begins closes the response; it cannot switch to JSON.

Example smoke tests (use a real link you are authorized to download):

```sh
read -r -p 'Authorized video URL: ' VIDEO_URL
export VIDEO_URL
node -e 'fetch("http://localhost:3000/api/info",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:process.env.VIDEO_URL,rights:true})}).then(async r=>{console.log(r.status,await r.json());process.exitCode=r.ok?0:1})'
curl --fail --get 'http://localhost:3000/api/download' --data-urlencode "url=$VIDEO_URL" --data-urlencode 'format=mp4-360' --data-urlencode 'rights=1' --output authorized.mp4
ffprobe -v error -show_streams authorized.mp4
```

## How the application works

Browser → Express middleware (Helmet, CORS, JSON limit, rate limiting) → bounded FIFO queue → canonical URL and policy → yt-dlp metadata → exact-height selector or MP3 conversion → per-job temporary folder → Node stream → browser. The extractor runs in its own process group on Linux; timeouts or browser disconnects terminate its subprocesses. A slot stays occupied until transfer finishes. The browser uses a save-file stream and real transfer progress where supported, otherwise a native attachment in a new tab (preparation/transfer status is then controlled by the browser). Files are removed at request completion; stale directories are cleaned on startup and every 30 seconds after 10 minutes of inactivity, never while active. A crash or offline server delays cleanup until restart.

Defaults: 10 API requests/minute/IP, 2 concurrent jobs, 8 waiting, 20 seconds max queue wait, 2 hours max video duration, 2 GiB working-file cap per job, 45 seconds metadata timeout, 10 minutes preparation and 10 minutes transfer timeout. The disk guard polls every 500 ms, so allow headroom or enforce filesystem/volume quotas. yt-dlp's filesize check is additionally used but not guaranteed on unknown-size streams. Peak merge usage can be greater than final file size. No persistent media cache or in-memory file buffering. The app offers only exact-height compatible MP4 sources (prefers H.264 + M4A, then other MP4 codecs), not arbitrary transcoding or upscaling. Some 4K MP4 files may use AV1/VP9 and not play on older devices. MP3 output bitrate does not improve source quality.

## Copyright policy and takedown workflow

Edit `config/blocklist.json` atomically (write a complete valid JSON file then rename it). Keep all four keys and string arrays. Example:

```json
{"videoIds":["AbCdEf123_-"],"channelIds":["UCexampleChannelIdentifier"],"allowedVideoIds":[],"allowedChannelIds":[]}
```

The Compose directory mount is read-only to the container but writable on the host. Policy is reread on requests; no restart is needed. Blocks override approvals; malformed/missing policy files fail closed. For cloud hosting without persistent disk, commit policy changes and redeploy, or attach a writable volume and set `BLOCKLIST_FILE` to the maintained file. Ensure only authorized administrators can edit it. There is no public admin endpoint. Do not commit rights-holder personal information to source control. For real notices record dates and disposition in a separate restricted register; verify the request, block promptly as applicable, respond to relevant parties and handle counter-notices in line with applicable law. Active transfers already underway cannot be recalled. Set real `COPYRIGHT_EMAIL` and complete the designated-agent information on the copyright page before public launch.

## VPS deployment (Ubuntu 24.04 or supported release)

1. Provision a Linux VPS with a starting budget of 2 vCPU, 4 GB RAM, at least 20 GB free disk and sufficient egress. For frequent 4K jobs use more CPU/disk; measure rather than assuming these defaults suffice.
2. Install Docker Engine and Compose v2 using the [official Ubuntu instructions](https://docs.docker.com/engine/install/ubuntu/). Also install `nginx`, `certbot`, `python3-certbot-nginx`, `ufw` and `git`: `sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx ufw git`.
3. Upload the extracted `ocpv` folder to `/opt/ocpv` (SCP, SFTP or a private Git repository). Ensure the deployment user owns it. From `/opt/ocpv`, copy `.env.example` to `.env`. Set `SITE_URL=https://YOUR_DOMAIN`, `CORS_ORIGINS=https://YOUR_DOMAIN`, `COPYRIGHT_EMAIL` to your real monitored email, and `TRUST_PROXY_HOPS=1` **only** when Nginx is the sole trusted proxy and the app is inaccessible directly. Set `REQUIRE_ALLOWLIST=true` with approved IDs for a restricted launch.
4. Point the domain's DNS A record to the VPS address; configure AAAA only if IPv6 is working. Run `docker compose up --build -d`. Confirm `curl -fsS http://127.0.0.1:3000/healthz`.
5. Copy `deploy/nginx.conf` to `/etc/nginx/sites-available/ocpv`, replace `ocpv.example.com` with the real hostname, and run:

```sh
sudo ln -s /etc/nginx/sites-available/ocpv /etc/nginx/sites-enabled/ocpv
sudo nginx -t && sudo systemctl reload nginx
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
sudo certbot --nginx -d YOUR_DOMAIN
sudo certbot renew --dry-run
```

6. Verify HTTPS, legal links, sitemap, robots, theme and downloads using authorized test media. Confirm the forwarded client IP cannot be forged; Nginx deliberately replaces X-Forwarded-For. Disable access logs containing query strings on other proxies too. Do not expose port 3000 publicly. For long transfers, preserve Nginx timeouts and disabled buffering.
7. Schedule updates in the deployment user's crontab (`crontab -e`), with Docker permissions:

```cron
17 3 * * * /opt/ocpv/scripts/update-ytdlp.sh >> /var/log/ocpv-update.log 2>&1
```

Create the log file with appropriate ownership or log to a writable deployment-user directory. `flock` prevents overlap. This rebuilds the image, checks the engine, runs tests, then replaces the old container. Updates restart the service and may interrupt in-flight requests, so schedule for a maintenance window. Store previous image digests for rollback and pin the build argument `YTDLP_PACKAGE=yt-dlp[default]==VERSION` to a validated version if needed. Use reviewed package and image updates for reproducible releases; the daily updater intentionally fetches newer extractor versions. For stable Next dependencies use the committed lockfile.

## Railway / Render deployment

These hosts can restrict request duration, disk, CPU, bandwidth and YouTube connectivity. Verify current policies and plan limits before relying on either platform; a successful app deploy does not imply successful extraction. Never attempt to circumvent platform or source access restrictions.

### Railway

1. Create a Git repository from the project (include the generated lockfile; exclude `.env`). Push it to your Git provider. In Railway create a new project and deploy from the repository. `railway.json` selects the Dockerfile and `/healthz`.
2. Add environment variables from `.env.example`, excluding `PORT` and `HOST` if the platform supplies them. Set the public HTTPS URL as both `SITE_URL` and `CORS_ORIGINS`, a real copyright email, and start with `MAX_CONCURRENT_JOBS=1`, a small `MAX_JOB_BYTES` such as `536870912` and lower duration limits. Determine the correct trusted proxy hop count from platform documentation and verify it; do not blindly trust forwarded headers. The image listens on `0.0.0.0:$PORT`.
3. Generate a domain or attach your own in networking settings. Redeploy after URL/policy changes. If using persistent policy, configure a volume and initialize a valid blocklist file with correct ownership. Do not share a working-media directory across replicas.
4. Trigger a daily deployment/rebuild through your approved CI or platform deployment integration to refresh yt-dlp. The VPS cron script assumes local Docker Compose and is not suitable inside Railway.

### Render

1. Create a new Docker Web Service linked to the repository, or use the included `render.yaml` as a Blueprint. Set the required env values and confirm the plan and resource caps. The service uses the Dockerfile, platform port and `/healthz`. `TRUST_PROXY_HOPS=1` in the example is a deployment assumption: verify or change it.
2. Set the public HTTPS `SITE_URL`, `CORS_ORIGINS`, `COPYRIGHT_EMAIL` and other settings; deploy. Confirm CPU/disk limits, and configure a persistent disk for policy if editing it outside Git. Use a directory writable by the `node` user.
3. Set up a scheduled CI deploy hook or manual rebuild for validated extractor updates. Do not bake deployment secrets into the image. Use an approved paid service plan for sustained load; check egress pricing and acceptable-use policies.

Platform docs: https://docs.railway.com/guides/dockerfiles and https://render.com/docs/docker.

## Test and release checklist

- `npm run test:core` runs dependency-free URL, format, queue, process, storage, and policy tests on Node 22.13+. `npm test` also runs Express endpoint integration tests with a mock extractor (not a live YouTube request). `npm run typecheck` and `npm run build` verify TS and Next.
- In Chrome, Firefox, Safari and mobile Safari/Android Chrome, inspect widths 320, 375, 768, 1024, 1440 and 1920. Confirm no horizontal overflow, contrast, keyboard tab order, visible focus, 44px targets, clipboard permission failure, light/dark persistence and reduced-motion support. Confirm native downloads and file-picker downloads separately.
- With a video you are authorized to obtain, check available 360p through 4K, MP3 bitrate via ffprobe, private/age-restricted rejection, invalid URL, blocklist, rate limit, queue saturation, timeout, cancellation, and temp cleanup. Test disk exhaustion and process termination in staging.
- Verify TLS, reverse-proxy header trust, current dependencies (`npm audit`), DNS/egress restrictions, workload isolation, backups of policy, logs and retention, data processing/hosting notices, operator contact and rights authorization. The supplied CSP allows inline scripts/styles for Next hydration and theme initialization; harden with a reviewed nonce-based CSP before a higher-security production deployment. Place the app in a network-isolated environment with no access to internal/cloud metadata endpoints; canonical YouTube URLs do not eliminate all upstream parser or redirect risks.
- Optional production improvements: shared Redis rate limiting, durable policy store, per-IP concurrency quotas, a dedicated job-worker service, stronger disk quotas, metrics/alerting, approved authorized source allowlisting, security review, and automated browser/real-media tests. Current implementation is intentionally single-instance.

## Troubleshooting / monitoring

| Symptom | Action |
|---|---|
| Engine unavailable | `docker compose run --rm ocpv yt-dlp --version`; ensure executable is on PATH. |
| Merge or MP3 fails | `docker compose run --rm ocpv ffmpeg -version`; check free space and logs. |
| YouTube asks to sign in or returns 429 | Treat as unsupported/temporarily unavailable; do not bypass restrictions. Check whether service use is permitted. |
| No 1080p or 4K option | Compatible exact-height MP4 streams are not exposed. Check metadata and extractor version. |
| 403 origin | Set `CORS_ORIGINS` to exact public origin(s), including scheme, no trailing slash. |
| All clients share rate limit | Verify proxy hops and access isolation; never disable protections to hide misconfiguration. |
| 503 busy | Lower max job sizes, examine workload and queue, upgrade capacity if justified. |
| 504 or browser timeout | Check app and platform timeouts; test smaller files, review architecture for long jobs. |
| Policy unavailable | Restore readable valid `BLOCKLIST_FILE` JSON with all keys. |
| Temp volume fills | Check abandoned folders, quotas and permissions; stop service before manual removal of active folders. |

Monitor CPU, RAM, temporary disk usage, job/queue latency, success and failure codes, rate-limit events, bandwidth/egress cost, extractor changes, legal requests and upstream/platform policy changes. Logs are JSON and avoid raw URLs or IP addresses in application-level events; infrastructure logs may contain them, so verify settings. Health checks only report app liveness; use separate authorized staging smoke tests for media availability.

## Handover verification status

All 10 core tests were executed in the creation environment and passed. A syntax-only transpilation check of all 26 TypeScript/TSX implementation and test files found no syntax errors. npm registry DNS access was unavailable, so dependencies could not be installed, the full Express tests and Next.js typecheck/build could not run, and no actual YouTube download, Docker build, or responsive browser rendering was verified there. The app is a deployment candidate, not a certified production release. Complete the test and release checklist first. No lockfile is provided until dependencies can be resolved. The sample contact and domain values are intentional deployment configuration placeholders; replace them before launch.
