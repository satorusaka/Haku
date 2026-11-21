FROM node:24-alpine3.24@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
COPY apps ./apps
COPY packages ./packages
ARG HAKU_REFERENCE_V1=1
RUN npm ci && VITE_HAKU_REFERENCE_V1="${HAKU_REFERENCE_V1}" npm run build

FROM build AS dependencies
RUN npm ci --omit=dev --workspace=@haku/server --workspace=@haku/contracts

FROM node:24-alpine3.24@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS runtime
ARG HAKU_BUILD_VERSION=dev
ARG HAKU_REFERENCE_V1=1
ENV NODE_ENV=production HAKU_BUILD_VERSION=${HAKU_BUILD_VERSION} HAKU_REFERENCE_V1=${HAKU_REFERENCE_V1}
# Build tooling and its transitive packages are unnecessary in the serving image.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
    /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
COPY LICENSE ./LICENSE
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=dependencies /app/apps/server/package.json ./apps/server/package.json
COPY --from=dependencies /app/apps/server/src ./apps/server/src
COPY --from=dependencies /app/apps/server/migrations ./apps/server/migrations
COPY --from=dependencies /app/packages/contracts ./packages/contracts
COPY --from=build /app/apps/studio/dist ./apps/studio/dist
COPY --from=build /app/apps/display/dist ./apps/display/dist
USER node
EXPOSE 8080
ENTRYPOINT ["node", "apps/server/src/main.ts"]
CMD ["serve-v1"]
