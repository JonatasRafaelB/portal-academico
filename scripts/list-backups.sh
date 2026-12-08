#!/bin/sh
# List the available backups (size + date). Runs inside the backup container.
#
# Usage (from the host):
#   docker compose run --rm backup sh /scripts/list-backups.sh
set -eu

OUTDIR="${BACKUP_DIR:-/var/backups}"

if [ ! -d "$OUTDIR" ] || [ -z "$(ls -A "$OUTDIR" 2>/dev/null)" ]; then
    echo "[backups] No backups found in $OUTDIR"
    exit 0
fi

ls -lh "$OUTDIR"/escola_backup_*.dump | sed 's/^/  /'
