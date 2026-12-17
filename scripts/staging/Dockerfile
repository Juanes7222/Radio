FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS base
FROM amazon/aws-cli:2.31.0@sha256:3b018ce74732c98acf6f1de59b3a89587cb7f9eb6ea0d1447d1779091b2bf057 AS aws-cli

FROM base AS recovery
RUN apt-get update && apt-get install -y --no-install-recommends git sqlite3 && rm -rf /var/lib/apt/lists/*
RUN apt-get update && apt-get install -y --no-install-recommends curl nginx && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY scripts/deploy.sh scripts/backend-release.sh scripts/frontend-release.sh scripts/install-service-permissions.sh scripts/lib.sh scripts/radio-backup.sh scripts/radio-backup-r2.sh scripts/radio-restore.sh scripts/
COPY scripts/nginx scripts/nginx/
COPY scripts/staging/recovery.sh scripts/staging/
RUN sed -i 's/\r$//' scripts/*.sh scripts/staging/recovery.sh
CMD ["bash", "/app/scripts/staging/recovery.sh"]

FROM base AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates ffmpeg openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches patches
COPY backend/package.json backend/package.json
COPY packages/types/package.json packages/types/package.json
COPY packages/infisical-config/package.json packages/infisical-config/package.json
RUN pnpm --filter '@radio/backend...' install --frozen-lockfile
COPY backend backend
COPY packages/types packages/types
COPY packages/infisical-config packages/infisical-config
RUN pnpm --filter @radio/types build && pnpm --filter @radio/infisical-config build && pnpm --filter @radio/backend build
RUN apt-get update && apt-get install -y --no-install-recommends sqlite3 && rm -rf /var/lib/apt/lists/*
COPY --from=aws-cli /usr/local/aws-cli /usr/local/aws-cli
COPY scripts/lib.sh scripts/radio-backup.sh scripts/radio-backup-r2.sh scripts/radio-restore.sh scripts/
COPY scripts/staging/backup-control.ts scripts/staging/permissions.sh scripts/staging/
COPY scripts/staging/backup-systemctl.sh /usr/local/bin/systemctl
RUN sed -i 's/\r$//' scripts/*.sh scripts/staging/*.sh /usr/local/bin/systemctl \
    && ln -s /usr/local/aws-cli/v2/current/bin/aws /usr/local/bin/aws \
    && chmod 755 /usr/local/bin/systemctl \
    && groupadd --system radio-data && groupadd --system radio-backup-view \
    && useradd --system --user-group -G radio-data,radio-backup-view radio \
    && useradd --system -g radio-backup-view -G radio-data radio-backup \
    && install -m 644 /dev/null /run/lock/radio-deploy.lock \
    && printf '%s\n' 'RADIO_BACKEND_RELEASE=staging-release' > backend/.radio-release.env \
    && ln -s /app/backend/dist /app/backend-active
