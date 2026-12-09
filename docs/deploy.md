# Deploying Voltaic Supply on your own server

> User-owned file (not in `ecomm.lock.json`): `ecomm generate --force` keeps it and `ecomm verify` ignores it.
> The same applies to `Dockerfile`, `.dockerignore` and `deploy/`.

The storefront is a React Router v7 SSR app. It runs as one Node container behind
[Caddy](https://caddyserver.com/), which terminates TLS and obtains/renews the certificate automatically.
With no environment variables it serves the built-in **mock catalogue** (synthetic demo data) — no Shopify
store, no secrets needed.

| Piece | File | Notes |
|---|---|---|
| Image | `Dockerfile` | multi-stage, `node:22-alpine`, runs as the non-root `node` user, `HEALTHCHECK` on `/`, ~270 MB unpacked / ~65 MB compressed |
| Stack | `deploy/docker-compose.yml` | `storefront` (port 3000, internal only, read-only FS) + `caddy` (80/443) |
| Proxy | `deploy/Caddyfile` | automatic HTTPS for `$DOMAIN`, gzip/zstd, HSTS and basic security headers, immutable cache for `/assets/*` |

## 1. Prepare a fresh Ubuntu server (22.04 / 24.04)

```bash
# Docker Engine + compose plugin (official convenience script)
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER" && newgrp docker

# Firewall: SSH + HTTP + HTTPS (UDP 443 for HTTP/3)
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw allow 443/udp
sudo ufw --force enable
```

DNS: point an `A` (and `AAAA`, if the server has IPv6) record of your domain, e.g. `shop.example.com`,
to the server **before** the first start — Caddy needs it to pass the ACME challenge.

## 2. Start

```bash
git clone https://github.com/<owner>/voltaic-supply.git && cd voltaic-supply
DOMAIN=shop.example.com docker compose -f deploy/docker-compose.yml up -d --build
docker compose -f deploy/docker-compose.yml ps        # storefront must be "healthy"
curl -I https://shop.example.com/
```

To avoid typing `DOMAIN` every time, put `DOMAIN=shop.example.com` into `deploy/.env` (read by compose;
git-ignored by the root `.gitignore` rule `.env`).

## 3. Update

```bash
git pull
docker compose -f deploy/docker-compose.yml up -d --build
docker image prune -f
```

## 4. Live Shopify mode (optional)

Mock mode is the default. To connect a real store, create `.env` in the repo root with
`SHOPIFY_STORE_DOMAIN`, `SHOPIFY_STOREFRONT_TOKEN` and `SHOPIFY_STOREFRONT_TOKEN_TYPE` (see `.env.example`),
uncomment `env_file: ../.env` in `deploy/docker-compose.yml` and run `up -d` again. Never commit `.env`.

## Local check without a domain

```bash
# Container only (http://localhost:5185)
docker build -t voltaic-supply:local .
docker run --rm -p 5185:3000 voltaic-supply:local

# Full stack with Caddy's local CA (self-signed): https://localhost:5188
DOMAIN=localhost HTTP_PORT=5187 HTTPS_PORT=5188 docker compose -f deploy/docker-compose.yml up -d --build
curl -k https://localhost:5188/
```

## Troubleshooting

- `docker compose logs caddy` — certificate errors usually mean DNS does not point to the server yet
  or port 80/443 is blocked.
- `docker compose logs storefront` — the app logs `[react-router-serve] http://localhost:3000` on start.
- Caddy keeps certificates in the `caddy_data` volume; do not delete it on updates (Let's Encrypt rate limits).
