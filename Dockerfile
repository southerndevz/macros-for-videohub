# The build output is plain JS and static files, so build once on the
# native platform and only switch platforms for the small runtime stage.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /src
# The desktop app's Electron download isn't needed here.
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1 CI=true
RUN npm install -g pnpm@12.15.0
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build:server

FROM node:22-alpine
LABEL org.opencontainers.image.title="Macros for Videohub" \
      org.opencontainers.image.description="Macro and salvo controller for Videohub video routers" \
      org.opencontainers.image.source="https://github.com/southerndevz/macros-for-videohub"
WORKDIR /app
COPY --from=build /src/apps/desktop/dist/server ./server
COPY --from=build /src/apps/desktop/dist/public ./public
COPY LICENSE ./
# Saved Videohubs, macros and the admin password live in /data.
RUN mkdir -p /data && chown node:node /data
VOLUME /data
ENV PORT=8080 HOST=0.0.0.0 DATA_DIR=/data VIDEOHUB_PORTS=9990
EXPOSE 8080
USER node
CMD ["node", "server/server.cjs"]
