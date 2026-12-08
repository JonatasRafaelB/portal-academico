#!/bin/sh
# Startup script for the production container:
#   1. fail fast when the environment is missing
#   2. wait for PostgreSQL to be ready (Compose `depends_on` usually covers
#      this; this is a safety net when the app container is started alone)
#   3. apply pending Prisma migrations (idempotent — no-op when nothing pending)
#   4. start the Next.js standalone server
set -eu

# --- 1. Environment ---------------------------------------------------------
if [ -z "${DATABASE_URL:-}" ] && [ ! -f /app/.env ]; then
    echo "[app] ERROR: DATABASE_URL is not set and /app/.env is missing." >&2
    echo "[app] Run install.ps1 / install.sh first (it creates .env)." >&2
    exit 1
fi

# --- 2. Wait for PostgreSQL -------------------------------------------------
DB_HOST="${DB_HOST:-postgres}"
DB_PORT="${DB_PORT:-5432}"

echo "[app] Waiting for PostgreSQL at ${DB_HOST}:${DB_PORT} ..."
i=0
until node -e "
    const net = require('net');
    const s = net.connect(${DB_PORT}, '${DB_HOST}');
    s.on('connect', () => process.exit(0));
    s.on('error', () => process.exit(1));
"; do
    i=$((i + 1))
    if [ "$i" -ge 60 ]; then
        echo "[app] ERROR: PostgreSQL did not become ready in time." >&2
        exit 1
    fi
    sleep 1
done
echo "[app] PostgreSQL is ready."

# --- 3. Pending migrations ---------------------------------------------------
echo "[app] Applying pending Prisma migrations ..."
./node_modules/.bin/prisma migrate deploy

# --- 4. Start the production server ------------------------------------------
echo "[app] Starting Next.js server on port ${PORT} ..."
exec node server.js
