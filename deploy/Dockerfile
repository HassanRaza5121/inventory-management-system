FROM node:24-bookworm-slim AS base
WORKDIR /app

FROM base AS prisma
RUN --mount=type=secret,id=build_ca,target=/run/secrets/build_ca,mode=0444 \
    set -eu; \
    if [ -f /run/secrets/build_ca ]; then \
      sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources; \
      apt-get -o Acquire::https::CaInfo=/run/secrets/build_ca update; \
      apt-get -o Acquire::https::CaInfo=/run/secrets/build_ca install -y --no-install-recommends ca-certificates openssl; \
    else \
      apt-get update; \
      apt-get install -y --no-install-recommends ca-certificates openssl; \
    fi; \
    rm -rf /var/lib/apt/lists/*
ENV HUSKY=0 NEXT_TELEMETRY_DISABLED=1
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node backend/ backend/
COPY --chown=node:node frontend/ frontend/
COPY --chown=node:node deploy/postgres/limit-runtime.cjs deploy/postgres/limit-runtime.cjs
RUN --mount=type=secret,id=build_ca,target=/run/secrets/build_ca \
    --mount=type=cache,target=/root/.npm \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; \
    npm ci --ignore-scripts && npm run db:generate

FROM prisma AS build
ENV INVENTORY_API_ORIGIN=http://api:3001
RUN --mount=type=cache,target=/root/.npm \
    npm run build && npm prune --omit=dev --ignore-scripts --offline && rm -rf frontend/.next/cache

FROM prisma AS migrate
USER node
CMD ["sh", "-c", "npm run db:migrate -w backend && node deploy/postgres/limit-runtime.cjs"]

FROM base AS api
ENV NODE_ENV=production API_HOST=0.0.0.0 API_PORT=3001
WORKDIR /app/backend
COPY --from=build /app/backend/dist ./dist
COPY --from=build /app/backend/prisma/migrations ./prisma/migrations
COPY --from=build /app/backend/node_modules ./node_modules
COPY --from=build /app/node_modules /app/node_modules
USER node
CMD ["node", "dist/main.js"]

FROM base AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 INVENTORY_API_ORIGIN=http://api:3001
WORKDIR /app/frontend
COPY --from=build --chown=node:node /app/frontend/package.json /app/frontend/next.config.ts ./
COPY --from=build --chown=node:node /app/frontend/.next ./.next
COPY --from=build --chown=node:node /app/frontend/public ./public
COPY --from=build /app/node_modules /app/node_modules
USER node
CMD ["node", "../node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "3000"]
