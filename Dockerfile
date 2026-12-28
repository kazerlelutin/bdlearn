# syntax=docker/dockerfile:1
FROM node:24-slim AS node
FROM oven/bun:1.3.14 AS source
WORKDIR /app
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY package.json bun.lock ./
COPY packages/course-engine/package.json ./packages/course-engine/package.json
RUN bun install --frozen-lockfile
COPY . .

FROM source AS development
ENV DATA_DIR=/data
EXPOSE 3000
CMD ["bun", "run", "dev", "--host", "0.0.0.0"]

FROM source AS build
RUN bun run build

FROM oven/bun:1.3.14 AS production
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/data
COPY --from=build --chown=bun:bun /app/.output ./.output
COPY --from=build --chown=bun:bun /app/course ./course
COPY --from=build --chown=bun:bun /app/launcher/files.ts /app/launcher/launcher.ts /app/launcher/state.ts ./launcher/
RUN mkdir -p /data && chown bun:bun /data
USER bun
EXPOSE 3000
VOLUME ["/data"]
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 CMD ["bun", "-e", "try { process.exit((await fetch('http://127.0.0.1:' + process.env.PORT + '/healthz')).ok ? 0 : 1) } catch { process.exit(1) }"]
CMD ["bun", "launcher/launcher.ts"]
