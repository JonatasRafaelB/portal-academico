# =============================================================================
# Escola — production image (Next.js 16 + PostgreSQL)
# =============================================================================
# Multi-stage build:
#
#   1. deps    — install dependencies from the lockfile
#   2. builder — generate the Prisma client and build Next.js (standalone)
#   3. runner  — minimal runtime: standalone output + Prisma CLI so that
#                `prisma migrate deploy` can run at container startup
#
# The final image contains only what is needed to run the application
# (no development dependencies, no source artifacts). It runs as the
# non-root `node` user and exposes only the application port.
#
# The host `.env` is bind-mounted into the container (see docker-compose.yml)
# so secrets never end up baked into the image.
# =============================================================================

# ---------- Stage 1: dependencies ----------
FROM node:20-alpine AS deps
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
# Dev dependencies (incl. @tailwindcss/turbopack, the CSS loader registered in
# next.config.ts) are needed to run `next build`. They never reach the final
# image: the runner stage only copies the traced .next/standalone output.
RUN npm ci --include=dev --loglevel=error

# ---------- Stage 2: builder ----------
FROM node:20-alpine AS builder
WORKDIR /app
ENV NODE_ENV=production
# Build-time placeholder: Next.js imports the Prisma client while collecting
# page data, and lib/prisma.ts throws without DATABASE_URL. The real value
# comes from the host .env (bind-mounted) at runtime.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/package.json /app/package-lock.json ./
COPY . .
RUN npx prisma generate && npm run build

# ---------- Stage 3: production runner ----------
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
# The standalone output ships its traced (runtime-only) node_modules plus the
# app's package.json. NOTE: the traced node_modules is INCOMPLETE — it only
# holds the packages Next.js traced for the server, so several runtime
# dependencies (e.g. next-auth, exceljs, marked, zod, @prisma/adapter-pg) are
# missing and must be installed here.
COPY --from=builder /app/.next/standalone/. .
# Reconcile the full production dependency tree (from the manifest) and add the
# Prisma CLI + dotenv, which the container needs at startup to run `prisma
# migrate deploy`. Dev dependencies are omitted so the app's dev toolchain
# (typescript, eslint, tailwind, @types, ...) never reaches the image. No
# lockfile is used on purpose: the standalone does not ship one, and installing
# against the app's lockfile would re-introduce the app's dev dependencies
# (e.g. typescript) as locked packages.
RUN node -e 'const fs=require("fs");const p=JSON.parse(fs.readFileSync("package.json","utf8"));delete p.devDependencies;p.dependencies=p.dependencies||{};p.dependencies.prisma="7.10.1";p.dependencies.dotenv="^16.4.5";fs.writeFileSync("package.json",JSON.stringify(p,null,2));' && \
    rm -f package-lock.json && \
    npm install --omit=dev --no-audit --no-fund --no-package-lock --loglevel=error && \
    rm -rf node_modules/@types
# PostgreSQL 16 client tools (pg_dump / pg_restore) so the app can create and
# restore database backups from the admin panel. The version must match the
# server (postgres:16) to keep the backup format compatible.
RUN apk add --no-cache postgresql16-client
# Only the files required to run the application:
COPY --from=builder /app/public ./public
# Static assets (JS chunks, CSS, fonts/media) live in .next/static — this is
# NOT inside the standalone directory, so copy it explicitly. Without it the
# Next.js server 404s every /_next/static/* request.
COPY --from=builder /app/.next/static /app/.next/static
# The /docs page reads docs/content/*.md at runtime (fs.readFileSync, see
# app/docs/page.tsx). Next.js standalone usually traces these in, but copy them
# explicitly so the page never depends on build-time tracing behavior.
COPY --from=builder /app/docs/content /app/docs/content
# Full Prisma directory (schema + migrations) so the entrypoint can run
# `prisma migrate deploy` at startup to apply pending migrations.
COPY --from=builder /app/prisma /app/prisma
COPY --from=builder /app/prisma.config.js /app/prisma.config.js
COPY docker-entrypoint.sh /app/docker-entrypoint.sh
# COPY preserves host permissions; make sure the entrypoint is executable
# inside the image regardless of how the repo was checked out (Windows,
# git with core.fileMode=false, sync tools that strip the +x bit, ...).
RUN chmod +x /app/docker-entrypoint.sh
RUN chown -R node:node /app
USER node
EXPOSE 3000
ENTRYPOINT ["/app/docker-entrypoint.sh"]
