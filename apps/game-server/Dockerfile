# Multi-stage production Dockerfile for @gamehub/game-server (pnpm monorepo)

FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY apps/game-server/package.json ./apps/game-server/package.json
RUN pnpm install --frozen-lockfile --filter @gamehub/game-server...

FROM deps AS builder
COPY tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY apps/game-server ./apps/game-server
RUN pnpm --filter @gamehub/shared build && pnpm --filter @gamehub/game-server build

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=2567

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY apps/game-server/package.json ./apps/game-server/package.json
RUN pnpm install --prod --frozen-lockfile --ignore-scripts --filter @gamehub/game-server...

COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/game-server/dist ./apps/game-server/dist

USER node
EXPOSE 2567

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 2567) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/game-server/dist/index.js"]
