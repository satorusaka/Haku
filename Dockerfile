FROM node:24-alpine3.24@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS node-base
# Require the Alpine fixes for BusyBox and OpenSSL until the upstream image includes them. Minimums, not exact
# releases: Alpine keeps only the newest release of a package, so an exact pin breaks when it publishes another.
RUN apk add --no-cache 'busybox>=1.37.0-r33' 'busybox-binsh>=1.37.0-r33' 'ssl_client>=1.37.0-r33' \
      'libcrypto3>=3.5.10-r0' 'libssl3>=3.5.10-r0' \
    && rm -f /var/log/apk.log

FROM node-base AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.json THIRD_PARTY_NOTICES.md ./
COPY apps ./apps
COPY packages ./packages
RUN npm ci
# The Display reports this as its app version, so it has to be known when the client is built.
ARG HAKU_BUILD_VERSION=dev
RUN npm run build --workspace=@haku/display --workspace=@haku/studio-web --workspace=@haku/extension-host

FROM build AS dependencies
RUN npm ci --omit=dev --workspace=@haku/server --workspace=@haku/contracts --workspace=@haku/extension-host

FROM node-base AS runtime
ARG HAKU_BUILD_VERSION=dev
ARG HAKU_REFERENCE_V1=1
ENV NODE_ENV=production HAKU_BUILD_VERSION=${HAKU_BUILD_VERSION} HAKU_REFERENCE_V1=${HAKU_REFERENCE_V1}
# Build tooling and its transitive packages are unnecessary in the serving image.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
    /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
COPY LICENSE THIRD_PARTY_NOTICES.md ./
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=dependencies /app/apps/server/package.json ./apps/server/package.json
COPY --from=dependencies /app/apps/server/src ./apps/server/src
COPY --from=dependencies /app/apps/server/migrations ./apps/server/migrations
COPY --from=dependencies /app/packages/contracts ./packages/contracts
COPY --from=dependencies /app/packages/extension-host ./packages/extension-host
COPY extensions ./extensions
COPY --from=build /app/apps/studio-web/dist ./apps/studio-web/dist
COPY --from=build /app/apps/display/dist ./apps/display/dist
# Last, so a new commit doesn't rebuild the layers above.
ARG HAKU_BUILD_COMMIT=
ARG HAKU_BUILD_DATE=
ENV HAKU_BUILD_COMMIT=${HAKU_BUILD_COMMIT} HAKU_BUILD_DATE=${HAKU_BUILD_DATE}
# The photo cache (HAK-543). A new volume mounted here takes this owner.
RUN install -d -o node -g node /var/cache/haku
USER node
EXPOSE 8080
ENTRYPOINT ["node", "apps/server/src/main.ts"]
CMD ["serve-v1"]
