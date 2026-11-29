# Disaster Recovery — Dorehami

This is the recovery order for a total or partial loss. It assumes the documented
backup and secret-store procedures exist. **No step here was executed against a
real VPS in Phase 9**; the database restore drill is the only executed part.

## 1. Decision order

1. **Protect people first:** if credentials may be exposed, rotate
   `SESSION_SECRET`, Kavenegar, MinIO and registry credentials before restoring.
2. **Preserve evidence:** snapshot disks/logs before rebuilding if the cause is
   unknown.
3. **Restore the smallest unit that explains the outage:** app → database →
   object storage → host/DNS.
4. **Verify readiness before reopening traffic.**
5. **Communicate** status and data-loss window; do not claim zero data loss
   without a verified backup timestamp.

## 2. Scenario A — bad application release

- Roll back by previous digest (PRODUCTION-RUNBOOK §8), no database restore.
- Verify `/api/health`, `/api/ready`, smoke test.
- Keep the failed image digest and logs; do not overwrite the release record.

## 3. Scenario B — failed migration

- The migrate service exits non-zero; it does not start the new app.
- Read `MIGRATIONS.md`; the migration transaction should have rolled back. Confirm
  `drizzle.__drizzle_migrations` count and schema state.
- Fix forward in a new commit, or restore the pre-deploy dump into a scratch
  database, validate, then into production. Never "repair" bookkeeping by hand.

## 4. Scenario C — database lost/corrupt

1. Stop app and proxy.
2. Create a new PostgreSQL volume/instance with the same major version (18).
3. Restore the newest verified dump into an existing empty `dorehami` database
   using `scripts/db-restore.sh` (checksum must pass).
4. Run `node scripts/db-migrate.mjs` to apply migrations newer than the dump.
5. Start app; check readiness; run smoke test; check counts.
6. Record the actual data-loss window (dump timestamp → incident).

## 5. Scenario D — MinIO/object storage lost

1. Restore the bucket from the off-site mirror/replication target.
2. Keep the bucket private; `node scripts/minio-check.mjs` must report no anonymous
   policy.
3. Database media rows reference object keys; rows whose objects are missing
   surface as missing images. Do not delete metadata to hide the gap.
4. If media cannot be restored, state the loss; the rest of the application can
   run without media.

## 6. Scenario E — host/VM lost

1. Provision a new host; install Docker Engine/Compose; apply firewall.
2. Restore the release directory from Git at the recorded commit, and
   `.env.production` from the secret store.
3. Recreate the TLS certificate (DNS must point to the new host; port 80 free for
   HTTP-01).
4. Pull the recorded image digest; create empty volumes.
5. Restore database, then MinIO.
6. `migrate`, `up -d`, `minio-check`, smoke test.
7. Update DNS/monitoring; watch errors for 24 hours.

## 7. Scenario F — secrets compromised

Rotate in this order: Kavenegar → MinIO → database password → `SESSION_SECRET` →
VAPID → registry. Rotating `SESSION_SECRET` invalidates every session and pending
OTP; that is expected. Restart the app and verify one login with an authorized
test number. Check audit/log access and issue a public notice if personal data was
exposed. Do not put rotated values in tickets.

## 8. Recovery acceptance

- `/api/ready` 200 with a migrated database.
- `node scripts/smoke-test.mjs` 18/18 against the public URL.
- Database row counts and marker/backup evidence checked.
- Media sample object readable; bucket still private.
- No secret value in logs, shell history or chat.
- A written record of the backup used and the data-loss window.
