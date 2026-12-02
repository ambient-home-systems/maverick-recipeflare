#!/bin/sh
# Starts the fetcher. First, unless told not to, brings yt-dlp up to date from
# PyPI: sites change and yt-dlp follows them within days. A Container's disk
# starts fresh each time, so this runs at every cold start. If the upgrade
# fails or takes too long, the version the image pins is used.
set -u

if [ "${FETCHER_UPGRADE:-on}" = "on" ]; then
  started=$(date +%s)
  if timeout 60 /venv/bin/pip install --quiet --no-cache-dir --disable-pip-version-check \
    --upgrade "yt-dlp[default,curl-cffi]" yt-dlp-ejs; then
    echo "fetcher: yt-dlp $(/venv/bin/yt-dlp --version) after $(( $(date +%s) - started ))s"
  else
    echo "fetcher: could not upgrade yt-dlp; using $(/venv/bin/yt-dlp --version)"
  fi
fi

exec node /app/src/server.ts
