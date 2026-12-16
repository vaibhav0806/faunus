FROM golang:1.25-bookworm AS go-build
WORKDIR /build
COPY api/go.mod api/go.sum ./
RUN go mod download
COPY api/*.go ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /faunus .

FROM scratch AS api
COPY --from=go-build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=go-build /faunus /faunus
USER 1001:1001
ENTRYPOINT ["/faunus"]

FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:24-bookworm-slim AS engine
WORKDIR /app
COPY --from=deps /app/node_modules/playwright ./node_modules/playwright
COPY --from=deps /app/node_modules/playwright-core ./node_modules/playwright-core
COPY package.json ./

FROM engine AS worker
COPY src ./src
USER 1001:1001
CMD ["node", "src/worker.ts"]

FROM engine AS browser
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN node node_modules/playwright/cli.js install --with-deps --only-shell chromium && rm -rf /var/lib/apt/lists/*
COPY src/chromium.ts ./src/chromium.ts
USER node
CMD ["node", "src/chromium.ts"]

FROM deps AS web
ENV NEXT_TELEMETRY_DISABLED=1
COPY tsconfig.json ./
COPY site ./site
COPY src ./src
COPY web ./web
COPY faunus/media ./faunus/media
RUN node_modules/.bin/next build site --webpack
ENV NODE_ENV=production
USER node
CMD ["node", "node_modules/next/dist/bin/next", "start", "site", "-p", "3000"]
