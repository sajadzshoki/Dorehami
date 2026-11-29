#!/usr/bin/env bash
# Logical PostgreSQL backup for Dorehami (custom format + checksum + retention).
#
# Usage:
#   DATABASE_URL='postgres://...' ./scripts/db-backup.sh
#
# Optional:
#   BACKUP_DIR=/var/backups/dorehami        (default: ./backups, mode 0700)
#   BACKUP_RETENTION_DAYS=30                (0 disables deletion)
#   BACKUP_AGE_RECIPIENT=age1...            (encrypt the dump with age)
#   PG_DUMP=/usr/lib/postgresql/18/bin/pg_dump
#   PG_RESTORE=/usr/lib/postgresql/18/bin/pg_restore
#
# The dump is written atomically: a partial file is never left with the final
# name. It is read back with `pg_restore --list` before the checksum is written.
# A non-zero exit means no usable backup exists; do not rotate anything.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
BACKUP_DIR="${BACKUP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
PG_DUMP="${PG_DUMP:-pg_dump}"
PG_RESTORE="${PG_RESTORE:-pg_restore}"

command -v "$PG_DUMP" >/dev/null 2>&1 || {
  echo "db-backup: pg_dump not found (set PG_DUMP to a PostgreSQL 18 binary)" >&2
  exit 1
}
command -v "$PG_RESTORE" >/dev/null 2>&1 || {
  echo "db-backup: pg_restore not found (set PG_RESTORE to a PostgreSQL 18 binary)" >&2
  exit 1
}

umask 077
install -d -m 0700 "$BACKUP_DIR"
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
final="$BACKUP_DIR/dorehami-$timestamp.dump"
partial="$final.partial"
trap 'rm -f "$partial"' EXIT

echo "db-backup: dumping to $final"
"$PG_DUMP" \
  --format=custom \
  --compress=9 \
  --no-owner \
  --no-privileges \
  --file="$partial" \
  "$DATABASE_URL"

# Read-back check: a truncated custom dump fails here, not during a restore.
"$PG_RESTORE" --list "$partial" >/dev/null
mv "$partial" "$final"

if [[ -n "${BACKUP_AGE_RECIPIENT:-}" ]]; then
  command -v age >/dev/null 2>&1 || {
    echo "db-backup: BACKUP_AGE_RECIPIENT is set but age is not installed" >&2
    exit 1
  }
  # A failed encryption must not leave a usable plaintext dump behind.
  rm -f "$final.age"
  if ! age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" --output "$final.age" "$final"; then
    rm -f "$final" "$final.age"
    echo "db-backup: encryption failed; no backup written" >&2
    exit 1
  fi
  rm -f "$final"
  final="$final.age"
fi

# Checksum lives next to the artifact and is checked by db-restore.sh.
(cd "$BACKUP_DIR" && sha256sum "$(basename "$final")" > "$(basename "$final").sha256")

if [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] && [[ "$RETENTION_DAYS" -gt 0 ]]; then
  find "$BACKUP_DIR" -maxdepth 1 -type f \
    \( -name 'dorehami-*.dump' -o -name 'dorehami-*.dump.age' -o -name 'dorehami-*.dump.sha256' -o -name 'dorehami-*.dump.age.sha256' \) \
    -mtime +"$RETENTION_DAYS" -print -delete
fi

echo "db-backup: wrote $final"
echo "db-backup: wrote $final.sha256"
