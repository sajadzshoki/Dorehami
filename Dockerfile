# syntax=docker/dockerfile:1.7
#
# Dorehami application image — ADR-0018 Option C (founder-approved default).
#
# Properties required by ADR-0018 / AC-P1 7 and enforced by tests:
#   * The default node image is an exact version tag, never `latest`. A release
#     build passes `--build-arg NODE_IMAGE=node:<version>-alpine<version>@sha256:…`
#     so the base layer is digest-pinned; the local default exists so the file can
#     be built without a registry lookup (see DEPLOYMENT-AND-BACKUP-PLAN.md).
#   * The build is reproducible from the committed lockfile (`--frozen-lockfile`).
#   * Only the production dependency graph and the built output reach the final
#     layer; no source, no dev dependencies, no .env, no secrets.
#   * The runtime process runs as a non-root user and the filesystem is read-only
#     at runtime (see compose.prod.yaml); the app writes no files.
#
# Build:   docker build -t dorehami-app:<git-sha> .
# Run:     docker run --rm -p 3000:3000 --env-file <secrets-file> dorehami-app:<sha>

ARG NODE_IMAGE=node:24.22.3-alpine3.24

# ---------- deps: full dependency tree, only for building ----------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable && apk add --no-cache libc6-compat
# Copy manifests first so dependency install is cached independently of source.
# `scripts/prepare.mjs` is needed by `postinstall`; it skips `nuxt prepare` in this
# manifest-only stage (and in production), so no config/types exist yet.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY scripts/prepare.mjs ./scripts/prepare.mjs
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile

# ---------- build: type-free, production-only output ----------
FROM deps AS build
WORKDIR /app
COPY . .
ENV NODE_ENV=production
RUN pnpm build

# ---------- production dependencies only (no dev tooling in the image) ----------
FROM deps AS prod-deps
WORKDIR /app
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --ignore-scripts=false

# ---------- runtime ----------
FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NITRO_HOST=0.0.0.0 \
    NITRO_PORT=3000 \
    NODE_OPTIONS=--enable-source-maps

# curl is needed by the container health check; nothing else is installed.
RUN apk add --no-cache curl \
 && addgroup -g 10001 -S dorehami \
 && adduser -u 10001 -S dorehami -G dorehami

# Application output + production node_modules + migration assets.
COPY --from=build --chown=root:root /app/.output ./.output
COPY --from=prod-deps --chown=root:root /app/node_modules ./node_modules
COPY --from=build --chown=root:root /app/db/migrations ./db/migrations
# Only the migration runner: the other scripts are development tooling.
COPY --from=build --chown=root:root /app/scripts/db-migrate.mjs ./scripts/db-migrate.mjs
COPY --from=build --chown=root:root /app/scripts/minio-check.mjs ./scripts/minio-check.mjs
COPY --from=build --chown=root:root /app/package.json ./package.json

USER 10001:10001
EXPOSE 3000

# Liveness only: readiness (DB + migrations) is probed by the orchestrator/Compose.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1

CMD ["node", ".output/server/index.mjs"]
