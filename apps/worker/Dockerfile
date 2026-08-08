FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* tsconfig.base.json ./
COPY apps/worker/package.json apps/worker/package.json
COPY packages/*/package.json packages/
RUN pnpm install --no-frozen-lockfile
COPY apps/worker apps/worker
COPY packages packages
RUN pnpm --filter @gateway/worker build
CMD ["pnpm", "--filter", "@gateway/worker", "start"]
