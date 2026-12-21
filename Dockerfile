# Image de production : un seul conteneur sert l'API, le temps réel (Socket.IO) et l'appli web.
# La compilation produit du JavaScript pur : on la fait sur la machine de build (rapide),
# et seule l'image finale est construite pour chaque processeur (amd64, arm64).
FROM --platform=$BUILDPLATFORM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages/engine/package.json packages/engine/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3001 \
    DB_FILE=/data/belote.db \
    WEB_DIST=/app/web
COPY --from=build /app/apps/server/dist/server.js ./server.js
COPY --from=build /app/apps/web/dist ./web
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3001
CMD ["node", "--disable-warning=ExperimentalWarning", "server.js"]
