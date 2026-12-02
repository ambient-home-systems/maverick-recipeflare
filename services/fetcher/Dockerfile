# The video fetcher: yt-dlp, ffmpeg and gallery-dl, and the small program that
# answers the Worker. Built by Wrangler at deploy and run as a Cloudflare
# Container. See "The fetcher" in docs/phase-3-plan.md.
#
# Licences: yt-dlp and yt-dlp-ejs come from PyPI (the Unlicense; the PyInstaller
# builds are avoided because they carry GPL code), ffmpeg and gallery-dl are
# Debian's packages (GPL), Deno is MIT. Each is a separate program in the
# image, not part of the app's code.

# Deno runs the JavaScript YouTube asks yt-dlp to solve.
FROM denoland/deno:bin-2.9.8 AS deno

FROM node:24-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates python3 python3-venv ffmpeg gallery-dl \
  && rm -rf /var/lib/apt/lists/*

COPY --from=deno /deno /usr/local/bin/deno

# The version the tests ran with. The start script upgrades it when it can.
ARG YTDLP_VERSION=2026.11.23
RUN python3 -m venv /venv \
  && /venv/bin/pip install --no-cache-dir --disable-pip-version-check \
    "yt-dlp[default,curl-cffi]==${YTDLP_VERSION}" yt-dlp-ejs \
  && chown -R node:node /venv

ENV PATH="/venv/bin:${PATH}" \
  YTDLP=/venv/bin/yt-dlp \
  PORT=8080 \
  NODE_ENV=production

WORKDIR /app
COPY --chown=node:node src ./src
COPY --chown=node:node entrypoint.sh ./entrypoint.sh

USER node
EXPOSE 8080
ENTRYPOINT ["/app/entrypoint.sh"]
