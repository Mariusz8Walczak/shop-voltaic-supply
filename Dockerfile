# syntax=docker/dockerfile:1
# Own-server image for the Voltaic Supply SSR storefront (React Router v7).
# User-owned file (not in ecomm.lock.json): `ecomm generate --force` keeps it and `ecomm verify` ignores it.
# Without SHOPIFY_STORE_DOMAIN / SHOPIFY_STOREFRONT_TOKEN the storefront runs on the built-in mock catalogue.

ARG NODE_IMAGE=node:22-alpine

# ---- build: install the workspace and build the SSR bundle ----
FROM ${NODE_IMAGE} AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm build \
 && pnpm --filter=storefront --prod deploy /prod \
 && cp -r storefront/build /prod/build

# ---- runtime: production dependencies + build output only ----
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /prod/package.json ./package.json
COPY --from=build --chown=node:node /prod/node_modules ./node_modules
COPY --from=build --chown=node:node /prod/build ./build
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "node_modules/@react-router/serve/bin.js", "./build/server/index.js"]
