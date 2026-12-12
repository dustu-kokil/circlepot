# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci \
  && sha256sum package-lock.json > /app/node_modules/.lock.sha256

FROM base AS dev
ENV NODE_ENV=development
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git \
  && rm -rf /var/lib/apt/lists/* \
  && printf '#!/bin/sh\nset -eu\nif [ -f package-lock.json ]; then\n  if [ ! -f node_modules/.lock.sha256 ] || ! sha256sum -c node_modules/.lock.sha256 >/dev/null 2>&1; then\n    npm ci\n    sha256sum package-lock.json > node_modules/.lock.sha256\n  fi\nfi\nexec "$@"\n' > /usr/local/bin/dev-entrypoint.sh \
  && chmod +x /usr/local/bin/dev-entrypoint.sh \
  && mkdir -p /app/.next /app/.circlepot /app/node_modules \
  && chown -R node:node /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json package-lock.json ./
USER node
EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/dev-entrypoint.sh"]
CMD ["npx", "--no-install", "next", "dev", "--hostname", "0.0.0.0", "--port", "3000"]

FROM base AS builder
ENV NODE_ENV=production
ENV NEXT_OUTPUT=standalone
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM base AS runner
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
RUN mkdir -p /app/.circlepot && chown -R node:node /app
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/status').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "server.js"]
