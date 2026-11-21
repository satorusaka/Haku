FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
COPY apps ./apps
COPY packages ./packages
RUN npm ci && npm run build

FROM build AS dependencies
RUN npm ci --omit=dev --workspace=@haku/server --workspace=@haku/contracts

FROM node:24-bookworm-slim AS runtime
ARG HAKU_BUILD_VERSION=dev
ENV NODE_ENV=production HAKU_BUILD_VERSION=${HAKU_BUILD_VERSION}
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
CMD ["serve"]
