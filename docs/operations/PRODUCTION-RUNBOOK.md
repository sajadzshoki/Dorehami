# Production Runbook — Dorehami

**Status: not executed against a real VPS.** The topology, commands and checks are
implemented and statically verified; the Phase 9 host had no Docker daemon,
registry or public DNS. Every command below is deliberately explicit so a real
deployment can record evidence rather than infer success.

Read with [`DEPLOYMENT-AND-BACKUP-PLAN.md`](DEPLOYMENT-AND-BACKUP-PLAN.md),
[`RELEASE-CHECKLIST.md`](RELEASE-CHECKLIST.md) and
[`ENVIRONMENT-AND-SECRETS.md`](ENVIRONMENT-AND-SECRETS.md).

## 1. Topology

```
Internet :80/:443
        │
   nginx (proxy)  ── private Compose network ── app:3000 (non-root, read-only)
                                                ├── postgres:5432  (named volume)
                                                └── minio:9000     (named volume)
```

Only `proxy` publishes host ports. PostgreSQL and MinIO are not internet-facing;
the base Compose file additionally binds their published host ports to
`127.0.0.1` for host tooling. The MinIO browser console is disabled in production
(`MINIO_BROWSER=off`).

## 2. Prerequisites

- A Linux VPS with Docker Engine and Compose v2.
- A DNS **A/AAAA** record for `${DOMAIN}` pointing at the VPS.
- Firewall allowing only `22/tcp` (from trusted addresses), `80/tcp`, `443/tcp`.
  Do **not** open 5432 or 9000/9001.
- A container registry and a pulled image **by digest**.
- Kavenegar credentials, a VAPID key pair if push is enabled, and a password
  manager/secret store for the env file.
- Disk capacity for PostgreSQL + MinIO + backups; monitor it.

## 3. Host preparation

```bash
sudo install -d -m 0750 -o "$USER" -g "$USER" /srv/dorehami
cd /srv/dorehami
# copy the release: compose.yaml, compose.prod.yaml, deploy/, scripts/
install -d -m 0700 deploy/letsencrypt deploy/acme backups
```

Create `/srv/dorehami/.env.production` from `.env.production.example` and set mode
`0600`. It is never committed, copied into an image or printed. Generate each
secret independently with `openssl rand -hex 32`.

Validate the non-secret files before deploying:

```bash
node scripts/compose-check.mjs --schema       # 42 checks when COMPOSE_SCHEMA is set
node scripts/proxy-check.mjs                  # 27 checks
pnpm scan:secrets                             # repository + examples
```

## 4. TLS certificate (first boot)

The proxy template reads `/etc/letsencrypt/live/${DOMAIN}/fullchain.pem` and
`privkey.pem`; Nginx will not start without them. Obtain the first certificate
before starting Compose, when port 80 is free:

```bash
sudo certbot certonly --standalone -d "$DOMAIN" --agree-tos -m ops@example.com \
  --config-dir /srv/dorehami/deploy/letsencrypt \
  --work-dir /var/lib/letsencrypt --logs-dir /var/log/letsencrypt
```

`--config-dir` is required: the proxy container mounts
`/srv/dorehami/deploy/letsencrypt`, not the host's default `/etc/letsencrypt`.

Renewal uses the containerised webroot at `deploy/acme`:

```bash
sudo certbot renew --webroot -w /srv/dorehami/deploy/acme \
  --config-dir /srv/dorehami/deploy/letsencrypt \
  --work-dir /var/lib/letsencrypt --logs-dir /var/log/letsencrypt
docker compose -f compose.yaml -f compose.prod.yaml exec proxy nginx -s reload
```

Schedule renewal (systemd timer/cron) and alert if the certificate is < 21 days
from expiry.

## 5. Build, publish and pin the image

```bash
pnpm check
pnpm test:integration
pnpm image:build
pnpm image:verify
IMAGE_OUT_DIR=artifacts/image-b pnpm image:build
pnpm image:verify --compare artifacts/image-b
pnpm release:manifest
```

Push the image by tag, then resolve and record the **digest**:

```bash
docker build --build-arg NODE_IMAGE=node:24.22.3-alpine3.24@sha256:<digest> \
  -t "$REGISTRY/dorehami/app:$GIT_SHA" .
docker push "$REGISTRY/dorehami/app:$GIT_SHA"
docker buildx imagetools inspect "$REGISTRY/dorehami/app:$GIT_SHA"
```

Set `APP_IMAGE_REPOSITORY` and `APP_IMAGE_DIGEST=sha256:…` in
`.env.production`. Compose refuses an empty digest. Keep the generated
`artifacts/release-manifest.json` in the release record; it binds the digest to the
git commit, latest migration and build inputs.

## 6. First deployment

```bash
cd /srv/dorehami
export COMPOSE="docker compose --env-file .env.production -f compose.yaml -f compose.prod.yaml"

$COMPOSE pull
$COMPOSE run --rm migrate                 # must exit 0; halts on any failure
$COMPOSE up -d
$COMPOSE ps                              # postgres/minio healthy, app healthy, proxy healthy
$COMPOSE exec app node scripts/minio-check.mjs --create
BASE_URL=https://$DOMAIN node scripts/smoke-test.mjs
```

`migrate` is the same image and runs `scripts/db-migrate.mjs`; it is a separate
one-shot service with `restart: no`, so `up -d` does not race the schema. The app
waits for both PostgreSQL and MinIO to be healthy.

The private bucket is created by the application on first upload; the explicit
check above creates it earlier and asserts that no anonymous bucket policy is
attached. Do not make the bucket public.

## 7. Routine release

1. Run the repository gates (`pnpm check`, `pnpm test:integration`,
   `pnpm backup:drill`).
2. Build/push and record the digest (§5).
3. Take a database backup (§[`BACKUP-AND-RESTORE.md`](BACKUP-AND-RESTORE.md)).
4. Put the new digest in `.env.production`.
5. `$COMPOSE run --rm migrate`; stop if non-zero.
6. `$COMPOSE up -d --no-deps app proxy`; wait for `healthy`.
7. `BASE_URL=https://$DOMAIN node scripts/smoke-test.mjs`.
8. Record the result and keep the previous digest.

Schema changes are forward-only and expand/contract; see
[`MIGRATIONS.md`](MIGRATIONS.md).

## 8. Rollback

Rollback is by **digest**, never by rebuilding the old source:

```bash
# Previous digest is in the release record / artifacts/release-manifest.json.
sed -i "s/^APP_IMAGE_DIGEST=.*/APP_IMAGE_DIGEST=$PREVIOUS_DIGEST/" .env.production
$COMPOSE up -d --no-deps app proxy
BASE_URL=https://$DOMAIN node scripts/smoke-test.mjs
```

Do not run `migrate` for the old image: the current schema is already forward.
Rollback is safe only while the schema remains compatible with the previous
release (expand/contract). If a migration was destructive, restore the backup
instead and follow [`DISASTER-RECOVERY.md`](DISASTER-RECOVERY.md).

The local `pnpm deploy:drill` proves this sequence at the artifact level: v1
digest → v2 digest → rollback to v1 digest, health/readiness at every step, and
unchanged migration bookkeeping.

## 9. Operational commands

```bash
$COMPOSE ps
$COMPOSE logs -f --tail=200 app
$COMPOSE logs -f --tail=200 proxy
$COMPOSE exec postgres pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"
$COMPOSE exec app node scripts/minio-check.mjs
$COMPOSE exec app node scripts/db-migrate.mjs --dry-run
curl -fsS https://$DOMAIN/api/health
curl -fsS https://$DOMAIN/api/ready
```

Do not paste `.env.production`, cookies, OTPs, signed media URLs or full request
bodies into tickets or logs. Logs are JSON and redact configured keys; Nginx logs
the path without the query string so signed URLs are not recorded.

## 10. Stop and recreate

`docker compose down` keeps the named volumes. `down -v` destroys PostgreSQL and
MinIO data and is **forbidden** on production without a verified backup and an
explicit change record. Recreating a container (`up -d --force-recreate`) keeps
the volumes; this is the persistent-storage path that could not be executed in the
Phase 9 sandbox.
