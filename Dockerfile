FROM node:22-bookworm-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PATH=/opt/yt-dlp/bin:$PATH NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv ffmpeg ca-certificates tini && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/yt-dlp && /opt/yt-dlp/bin/pip install --upgrade pip
ARG YTDLP_PACKAGE=yt-dlp[default]
RUN /opt/yt-dlp/bin/pip install "$YTDLP_PACKAGE" && yt-dlp --version && ffmpeg -version | head -1
RUN mkdir -p /media-work /app && chown node:node /media-work /app
WORKDIR /app
COPY --chown=node:node package*.json ./
USER node
RUN if [ -f package-lock.json ]; then npm ci; else npm install --no-audit --no-fund; fi
COPY --chown=node:node . .
RUN npm test && npm run build
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0
EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["./node_modules/.bin/tsx", "server/index.ts"]
