# syntax=docker/dockerfile:1.7
# my-links — single image: Hono server + compiled admin + DB-IP country database.
# Built by GitHub Actions (the 1 GB production server never compiles anything).

FROM node:22-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY apps/admin/package.json apps/admin/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @my-links/admin build \
  && pnpm --filter @my-links/server build \
  && pnpm --filter @my-links/server deploy --prod --legacy /out

# DB-IP Lite (CC BY 4.0), refreshed at every build; the monthly file may not be out yet
# on the 1st, so fall back to the previous month.
FROM alpine:3.22 AS geo
ARG DBIP_MONTH=""
RUN set -eu; \
  cur="${DBIP_MONTH:-$(date -u +%Y-%m)}"; \
  y="${cur%-*}"; m="${cur#*-}"; m="${m#0}"; \
  if [ "$m" -eq 1 ]; then prev="$((y - 1))-12"; else prev="$(printf '%s-%02d' "$y" "$((m - 1))")"; fi; \
  for m in "$cur" "$prev"; do \
    if wget -q -O /tmp/db.mmdb.gz "https://download.db-ip.com/free/dbip-country-lite-$m.mmdb.gz"; then \
      gunzip -c /tmp/db.mmdb.gz > /dbip-country.mmdb && echo "DB-IP $m" && exit 0; \
    fi; \
  done; \
  echo "DB-IP download failed" >&2; exit 1

FROM node:22-bookworm-slim AS runtime
ARG APP_VERSION=dev
ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data \
    ADMIN_DIST=/app/admin \
    GEOIP_DB=/app/geo/dbip-country.mmdb \
    TRUST_PROXY=true \
    NODE_OPTIONS=--max-old-space-size=160 \
    APP_VERSION=${APP_VERSION}
WORKDIR /app
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/package.json ./package.json
COPY --from=build /app/apps/server/dist ./dist
COPY --from=build /app/apps/server/drizzle ./drizzle
COPY --from=build /app/apps/admin/dist ./admin
COPY --from=geo /dbip-country.mmdb ./geo/dbip-country.mmdb
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD node -e "fetch('http://127.0.0.1:3000/_healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/index.js"]
