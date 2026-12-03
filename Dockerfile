# syntax=docker/dockerfile:1.29
# ─── Build Stage ─────────────────────────────────
# node:26-alpine multi-arch index digest (26.14.0, 2026-12-01); Renovate keeps it current via the comment below
# renovate: image=node:26-alpine
ARG NODE_VERSION=26
ARG NODE_DIGEST=sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f
FROM node:${NODE_VERSION}-alpine@${NODE_DIGEST} AS builder

WORKDIR /app

# Build tools required by native modules (better-sqlite3, @napi-rs/canvas).
RUN apk add --no-cache python3 make g++

ENV NODE_ENV=production \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false \
    CI=1

# BuildKit cache mount keeps the npm cache across builds without bloating layers.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --include=dev

COPY tsconfig.json vite.config.ts tailwind.config.ts postcss.config.js ./
COPY src ./src
COPY frontend ./frontend
RUN npm run build && npm prune --omit=dev

# ─── Runtime Stage ───────────────────────────────
FROM node:${NODE_VERSION}-alpine@${NODE_DIGEST} AS runtime

ARG VCS_REF=unknown
ARG BUILD_DATE=unknown

WORKDIR /app

# apk upgrade + explicit packages for Trivy HIGH: CVE-2026-93990 (libexpat), CVE-2026-46675 (libpng),
# CVE-2026-140044 (busybox 1.37.0-r31), CVE-2026-107494 / CVE-2026-124709 (libssl3/libcrypto3 3.5.9-r1)
RUN apk upgrade --no-cache \
    && apk add --no-cache --upgrade tini su-exec fontconfig font-noto font-noto-emoji libssl3 libcrypto3 libexpat libpng busybox busybox-binsh ssl_client \
    && rm -rf /usr/local/lib/node_modules/npm \
              /usr/local/lib/node_modules/corepack \
              /opt/yarn-v1.22.22 \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx \
             /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg

ENV NODE_ENV=production \
    PUID=99 \
    PGID=100 \
    MAGGUU_BUILD_SHA=${VCS_REF} \
    MAGGUU_BUILD_DATE=${BUILD_DATE}

LABEL org.opencontainers.image.title="MagguuBot" \
      org.opencontainers.image.description="Discord bot + admin dashboard for Magguu media homelab" \
      org.opencontainers.image.source="https://github.com/Derpsen/MagguuBot" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.created="${BUILD_DATE}"

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-frontend ./dist-frontend
COPY --from=builder /app/package.json ./package.json
COPY LICENSE THIRD-PARTY-NOTICES.md ./
# Live /app/data is root-owned. The entrypoint chowns it to PUID:PGID and drops.
# PUID=0 keeps the old root process.
RUN mkdir -p /app/data
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod 755 /usr/local/bin/docker-entrypoint.sh

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.HTTP_PORT || 3000) + '/healthz').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "dist/index.js"]
