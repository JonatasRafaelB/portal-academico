#!/bin/sh
# Entry point of the backup service: runs a scheduled Postgres backup every
# BACKUP_INTERVAL_SECONDS (default 24 h). The install script creates the first
# backup right after startup, so the loop only handles the daily schedule.
set -u

INTERVAL="${BACKUP_INTERVAL_SECONDS:-86400}"
echo "[backup] Backup loop started (every ${INTERVAL}s, retention: ${BACKUP_RETENTION_DAYS:-7} days)"
while true; do
    sleep "$INTERVAL"
    echo "[backup] Scheduled backup at $(date -u '+%Y-%m-%d %H:%M:%S')"
    sh /scripts/backup.sh || echo "[backup] WARNING: scheduled backup failed"
done
