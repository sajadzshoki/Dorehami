# Backup and Restore — Dorehami

**What was actually verified on the Phase 9 host:** a PostgreSQL **18.6** cluster
was initialized, migrated (6 migrations), seeded with a marker row, dumped with
`scripts/db-backup.sh`, restored into a second database with
`scripts/db-restore.sh`, and checked: the marker and all 33 tables were present.
A tampered dump was rejected by the checksum before `pg_restore` ran.
`pnpm backup:drill` repeats the same exercise automatically (`8/8` pass). This was
a **local disposable cluster**, not a production backup destination.

Not verified: off-host object storage, encryption-key custody, MinIO replication,
container volume persistence across `docker compose down/up`, and restore into
the production host.

## 1. What must be backed up

| Asset | Mechanism | Frequency | Retention |
|---|---|---|---|
| PostgreSQL | `pg_dump --format=custom` + SHA-256 + optional age | daily, before every release | 7 daily + 4 weekly (provisional) |
| MinIO bucket | `mc mirror`/bucket replication to a second target | daily | same as media policy |
| Secrets/config | secret store; **not** a database backup | on change | versioned by secret store |
| Release image | registry by digest; manifest archived | every release | keep last 5 known-good |

Migrations are in Git; a restore is followed by `node scripts/db-migrate.mjs`
to apply anything newer than the dump.

## 2. Database backup

On the host (PostgreSQL 18 client tools installed, or use the container's
`pg_dump`):

```bash
cd /srv/dorehami
DATABASE_URL='postgres://dorehami:…@127.0.0.1:5432/dorehami' \
BACKUP_DIR=/var/backups/dorehami \
BACKUP_RETENTION_DAYS=30 \
BACKUP_AGE_RECIPIENT='age1…' \
./scripts/db-backup.sh
```

The script:

- creates the directory with mode `0700` and `umask 077`;
- writes a `.partial` file, verifies it with `pg_restore --list`, then renames it;
- writes `<dump>.sha256`;
- optionally encrypts with `age` and removes the plaintext;
- deletes artifacts older than the retention window only after a successful dump.

If `pg_dump` is not on the host, run it against the container and copy the result:

```bash
docker compose -f compose.yaml -f compose.prod.yaml exec -T postgres \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --compress=9 \
  > /var/backups/dorehami/dorehami-$(date -u +%Y%m%dT%H%M%SZ).dump
```

Then generate the checksum with `sha256sum` and copy off-host. The wrapper is
preferred because it performs read-back verification.

Schedule with a systemd timer or cron; alert if the newest backup is older than
26 hours, if the checksum fails, or if the off-host copy is missing. A backup that
has never been restored is not proven.

## 3. Database restore

**Stop the app first.** A restore while the application writes is not consistent.

```bash
cd /srv/dorehami
docker compose -f compose.yaml -f compose.prod.yaml stop app proxy
RESTORE_CONFIRM=restore \
DATABASE_URL='postgres://dorehami:…@127.0.0.1:5432/dorehami' \
BACKUP_AGE_IDENTITY=/root/age-identity.txt \
./scripts/db-restore.sh /var/backups/dorehami/dorehami-<UTC>.dump.age
docker compose -f compose.yaml -f compose.prod.yaml start app proxy
BASE_URL=https://$DOMAIN node scripts/smoke-test.mjs
```

The script verifies the checksum against the file's **bytes** (not a recorded file
name), decrypts if needed, restores with `--clean --if-exists --single-transaction
--exit-on-error`, then prints the `drizzle.__drizzle_migrations` count. The target
database must already exist; the script does not drop the database.

After restore, run `node scripts/db-migrate.mjs` if the dump predates migrations
that are already in the release. Migrations are forward-only; do not run the old
image's migrate step.

## 4. Media backup

The bucket is private and must be copied with credentials, never made public:

```bash
# On a host with mc configured for source and destination aliases:
mc mirror --overwrite --remove source/dorehami-media dest/dorehami-media
```

Or configure MinIO bucket replication to an off-site S3-compatible target. Verify
object count and a sample object's checksum after the first run. Media metadata in
PostgreSQL and objects in MinIO are a pair: take the database backup first, then
the media mirror, and restore in the opposite order.

An empty-bucket/private-policy check is available in
[`PRODUCTION-RUNBOOK.md`](PRODUCTION-RUNBOOK.md) §6
(`scripts/minio-check.mjs --create`). It was not run here because no MinIO daemon
was available.

## 5. Restore drill evidence

`pnpm backup:drill` (Phase 9, disposable PostgreSQL 18.6):

```
PASS  migrations apply to a fresh database
PASS  db-backup.sh writes a custom-format dump with checksum
PASS  checksum file exists
PASS  db-restore.sh verifies the checksum and restores
PASS  restored row is identical
PASS  migration bookkeeping survives — 6 migrations
PASS  restored schema is non-empty — 33 tables
PASS  tampered dump is rejected before pg_restore
```

Persistent data was also observed after stopping and restarting the same
PostgreSQL data directory: the marker row and 6 migration rows were still present.
That is **not** the same as container recreation on named volumes; Docker volume
persistence remains unverified in this sandbox.

## 6. RPO / RTO and escalation

Provisional RPO 24 hours and RTO 4 hours for the MVP. A restore that exceeds RTO
or fails verification is a severity-1 incident; preserve the failed dump, do not
overwrite it, and escalate to the owner. Restore into a scratch database during
drills, never over the only copy.
