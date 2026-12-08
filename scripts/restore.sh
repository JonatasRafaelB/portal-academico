#!/bin/sh
# Restore the database from a backup file.
#
# Usage (from the host):
#   docker compose run --rm backup sh /scripts/restore.sh <backup-file> [--yes]
#
#   <backup-file>  path inside the backup volume, e.g.
#                  /var/backups/escola_backup_20260101_120000.dump
#   --yes          skip the interactive confirmation (required in non-
#                  interactive mode). Without --yes the script asks
#                  "Type YES to confirm" and aborts on any other answer.
#
# IMPORTANT: stop the app before restoring (docker compose stop app), then
# start it again (docker compose up -d app).
set -eu

FILE=""
FORCE=0
for arg in "$@"; do
    case "$arg" in
        --yes) FORCE=1 ;;
        *) FILE="$arg" ;;
    esac
done

if [ -z "$FILE" ] || [ ! -f "$FILE" ]; then
    echo "[restore] Backup file not found: ${FILE:-<none>}" >&2
    exit 1
fi

if [ "$FORCE" -eq 0 ]; then
    if [ -t 0 ]; then
        echo "[restore] About to restore the database from: $FILE"
        read -r -p "Type YES to confirm the restore: " CONFIRM
        if [ "$CONFIRM" != "YES" ]; then
            echo "[restore] Aborted by the user." >&2
            exit 1
        fi
    else
        echo "[restore] Non-interactive restore requires the --yes flag." >&2
        exit 1
    fi
fi

echo "[restore] Restoring from $FILE ..."
PGPASSWORD="$POSTGRES_PASSWORD" pg_restore \
    -h "${PGHOST:-postgres}" -p "${PGPORT:-5432}" \
    -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
    --clean --no-owner --no-privileges \
    "$FILE"
echo "[restore] Restore completed."
