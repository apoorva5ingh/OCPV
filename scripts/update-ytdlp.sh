#!/usr/bin/env bash
# Rebuilds an immutable image rather than modifying the running container.
set -euo pipefail
cd "$(dirname "$0")/.."
exec 9>"${TMPDIR:-/tmp}/ocpv-update.lock"
flock -n 9 || exit 0
# Stop here on a failed build; the existing service continues to run.
docker compose build --pull --no-cache ocpv
docker compose run --rm --no-deps ocpv yt-dlp --version
docker compose run --rm --no-deps ocpv npm test
# This restarts the service; schedule during low traffic.
docker compose up -d --no-deps --wait ocpv
