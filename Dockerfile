FROM node:24.23.0-bookworm-slim AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS source
COPY . .

FROM source AS build
RUN npm run build

FROM source AS tools
ENV NODE_ENV=production TZ=Asia/Jakarta PATH=/app/node_modules/.bin:$PATH
RUN chown -R node:node /app
USER node

FROM node:24.23.0-bookworm-slim AS app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000 TZ=Asia/Jakarta NODE_OPTIONS="--require /app/http-timeouts.cjs"
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/src/server/http-timeouts.cjs ./http-timeouts.cjs
USER node
EXPOSE 3000
CMD ["node", "server.js"]
