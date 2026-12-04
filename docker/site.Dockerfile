# The minimal site as one image (S8): the site, the database driver, the admin and oks-ui. SQLite, uploads and backups
# live in /data. This is the baseline that the memory and start-time measurements run on (scripts/hosting-baseline.sh).
FROM node:22-slim AS build
# better-sqlite3 is built from source here, which needs Python and a C++ compiler.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
# The site imports the workspace packages from their built folders, so they are compiled first.
RUN pnpm exec tsc -b
# The pages read the database only when asked, so the build needs none.
RUN OKS_SQLITE_PATH=/nonexistent pnpm --filter @oks-page/site build

FROM node:22-slim
WORKDIR /app
COPY --from=build /app /app
# The site runs as the image's ordinary user "node" (uid 1000), not as root (step 287): a fault in the site or a
# package cannot change the program files or the rest of the container. The user may write only where the site
# writes: /data (the database, uploads and backups) and .next (the finished pages Next.js keeps). A folder of the
# host mounted at /data must be writable by uid 1000; a Docker volume gets the right owner by itself.
RUN mkdir -p /data && chown -R node:node /data /app/apps/site/.next
ENV NODE_ENV=production \
    PORT=3000 \
    OKS_SQLITE_PATH=/data/site.sqlite \
    OKS_UPLOADS_DIR=/data/uploads \
    OKS_BACKUP_DIR=/data/backups
VOLUME /data
EXPOSE 3000
USER node
WORKDIR /app/apps/site
# Docker marks the container unhealthy when the site stops answering or loses its database (/api/health, step 286).
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3000", "-H", "0.0.0.0"]
