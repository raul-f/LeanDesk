# Node 24.24.0, Debian bookworm. The manifest covers both target architectures.
FROM node:24.24.0-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS base

FROM base AS toolchain
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl zstd \
    && rm -rf /var/lib/apt/lists/*
ARG TARGETARCH
COPY lean-toolchain /tmp/lean-toolchain
RUN set -eu; \
    test "$(tr -d '\r\n' </tmp/lean-toolchain)" = 'leanprover/lean4:v4.37.0'; \
    case "$TARGETARCH" in \
      amd64) archive=lean-4.37.0-linux.tar.zst; sha=7b808df6098591a7f3ce1d473e7a6d55043683fc9fb35242db744ce871f25a43 ;; \
      arm64) archive=lean-4.37.0-linux_aarch64.tar.zst; sha=fa099aaa5180a3fe5ee9765eacab0db88f4c7c510b39fe01d03095643fef0483 ;; \
      *) echo "Unsupported Linux architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac; \
    curl -fLSs --retry 4 --retry-all-errors -o /tmp/lean.tar.zst \
      "https://github.com/leanprover/lean4/releases/download/v4.37.0/$archive"; \
    echo "$sha  /tmp/lean.tar.zst" > /tmp/lean.sha256; sha256sum -c /tmp/lean.sha256; \
    mkdir -p /opt/lean; \
    tar --no-same-owner --zstd -xf /tmp/lean.tar.zst -C /opt/lean --strip-components=1; \
    rm /tmp/lean.tar.zst

FROM base AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/
COPY shared/package.json ./shared/
RUN npm ci --include=dev --no-audit --no-fund
COPY . .
RUN npm run check && npm run build

FROM base AS production-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/
COPY shared/package.json ./shared/
RUN npm ci --omit=dev --workspace server --no-audit --no-fund

FROM base AS runtime
WORKDIR /app
COPY --from=toolchain /opt/lean /opt/lean
ENV PATH="/opt/lean/bin:${PATH}" NODE_ENV=production HOME=/tmp \
    LEANDESK_ENV_DIR=/mathlib LEANDESK_CONTAINER=1 LEANDESK_PORT=8765
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git tar gzip \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir /mathlib && chown node:node /mathlib
COPY scripts/node-failures.mjs ./scripts/
COPY scripts/environment.mjs scripts/mathlib.mjs scripts/mathlib-lock.json ./scripts/
COPY tests/mathlib.test.mjs ./tests/
COPY tests/checking-benchmark.mjs ./tests/
COPY tests/examples/harness.mjs ./tests/examples/
COPY --from=production-deps /app/node_modules ./node_modules
COPY server/migrations/ ./server/migrations/
COPY --from=build /app/client/dist ./client/dist
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/THIRD-PARTY.txt ./
COPY lean/TraceIndex.lean ./lean/
COPY tests/Example.lean ./tests/
COPY lakefile.toml lean-toolchain ./
USER 1000:1000
RUN lean --version && lake --version && lean tests/Example.lean && lean lean/TraceIndex.lean
EXPOSE 8765
HEALTHCHECK --interval=10s --timeout=4s --start-period=5s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.LEANDESK_PORT + '/').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "server/dist/index.mjs"]
