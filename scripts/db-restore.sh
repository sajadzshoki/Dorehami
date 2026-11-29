#!/usr/bin/env bash
# Restore a Dorehami logical backup into an existing PostgreSQL database.
#
# Usage:
#   RESTORE_CONFIRM=restore DATABASE_URL='postgres://...' ./scripts/db-restore.sh ./backups/dorehami-....dump
#
# The target database must already exist. `pg_restore --clean --if-exists`
# replaces the objects owned by the dump inside that database; it does NOT drop
# the database itself. STOP THE APPLICATION FIRST: a restore while the app is
# writing produces an inconsistent result.
#
# Optional:
#   BACKUP_AGE_IDENTITY=/path/to/identity.txt   (decrypt a `.age` backup)
#   PG_RESTORE=/usr/lib/postgresql/18/bin/pg_restore
#   PSQL=/usr/lib/postgresql/18/bin/psql
set -euo pipefail

backup="${1:-}"
if [[ -z "$backup" || ! -f "$backup" ]]; then
  echo "usage: RESTORE_CONFIRM=restore DATABASE_URL=... $0 <backup-file>" >&2
  exit 2
fi
: "${DATABASE_URL:?DATABASE_URL is required}"
if [[ "${RESTORE_CONFIRM:-}" != "restore" ]]; then
  echo "db-restore: refusing to run without RESTORE_CONFIRM=restore" >&2
  exit 2
fi

PG_RESTORE="${PG_RESTORE:-pg_restore}"
PSQL="${PSQL:-psql}"
command -v "$PG_RESTORE" >/dev/null 2>&1 || {
  echo "db-restore: pg_restore not found (set PG_RESTORE to a PostgreSQL 18 binary)" >&2
  exit 1
}

checksum="${backup}.sha256"
if [[ -f "$checksum" ]]; then
  # The checksum file records the basename at backup time. Compare the digest
  # directly so a renamed/copied backup is still verified and a stale file name
  # cannot mask a tampered dump.
  expected="$(awk 'NR==1 {print $1}' "$checksum")"
  actual="$(sha256sum "$backup" | awk '{print $1}')"
  if [[ -z "$expected" || "$expected" != "$actual" ]]; then
    echo "db-restore: checksum mismatch for $backup" >&2
    exit 1
  fi
  echo "db-restore: checksum OK"
else
  echo "db-restore: WARNING no checksum next to $backup; continuing" >&2
fi

restore_file="$backup"
temp_file=""
cleanup() {
  if [[ -n "$temp_file" ]]; then rm -f "$temp_file"; fi
}
trap cleanup EXIT

if [[ "$backup" == *.age ]]; then
  : "${BACKUP_AGE_IDENTITY:?BACKUP_AGE_IDENTITY is required for an encrypted dump}"
  command -v age >/dev/null 2>&1 || {
    echo "db-restore: age is not installed" >&2
    exit 1
  }
  temp_file="$(mktemp)"
  age --decrypt --identity "$BACKUP_AGE_IDENTITY" --output "$temp_file" "$backup"
  restore_file="$temp_file"
fi

echo "db-restore: restoring $restore_file"
"$PG_RESTORE" \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --single-transaction \
  --exit-on-error \
  --dbname="$DATABASE_URL" \
  "$restore_file"

echo "db-restore: restore committed; checking migration bookkeeping"
"$PSQL" "$DATABASE_URL" --no-psqlrc --tuples-only --command \
  "select count(*) || ' migration(s) recorded' from drizzle.__drizzle_migrations;"
echo "db-restore: start the application and run the readiness smoke test."
