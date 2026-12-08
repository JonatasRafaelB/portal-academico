#!/bin/sh
# Create a single Postgres backup (custom format, compressible) and apply the
# retention policy. Runs inside the backup container (postgres:16-alpine),
# where pg_dump is available.
#
# Usage (from the host):
#   docker compose run --rm backup sh /scripts/backup.sh
set -eu

OUTDIR="${BACKUP_DIR:-/var/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"
PGHOST="${PGHOST:-postgres}"
PGPORT="${PGPORT:-5432}"

mkdir -p "$OUTDIR"

TS="$(date -u +%Y%m%d_%H%M%S)"
FILE="$OUTDIR/escola_backup_$TS.dump"

echo "[backup] Creating backup: $FILE"
PGPASSWORD="$POSTGRES_PASSWORD" pg_dump \
    -h "$PGHOST" -p "$PGPORT" \
    -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
    -Fc -f "$FILE"
echo "[backup] Backup created: $FILE ($(du -h "$FILE" | cut -f1))"

# Retention: delete backups older than RETENTION_DAYS days.
find "$OUTDIR" -name "escola_backup_*.dump" -mtime +"$RETENTION_DAYS" -delete
echo "[backup] Retention applied (keeping the last $RETENTION_DAYS days)."
