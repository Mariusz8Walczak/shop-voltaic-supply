# Deploying Voltaic Supply on your own server

> User-owned file (owner: user in ecomm.lock.json): written once by the generator, kept by `ecomm generate --force`, ignored by `ecomm verify`.
> The same applies to `Dockerfile`, `.dockerignore` and `deploy/`.

The storefront is a React Router v7 SSR app. It runs as one Node container behind [Caddy](https://caddyserver.com/), which terminates TLS and obtains/renews the certificate automatically.
With no environment variables it serves the built-in **mock catalogue** (synthetic data) — no backend and no secrets needed.

| Piece | File | Notes |
|---|---|---|
| Image | `Dockerfile` | multi-stage, `node:22-alpine`, non-root `node` user, `HEALTHCHECK` on `/`; runs `storefront/server.mjs`, which trusts `X-Forwarded-Proto` from private addresses (`TRUST_PROXY`) so form actions pass React Router's origin check behind Caddy |
| Stack | `deploy/docker-compose.yml` | `storefront` (port 3000, internal only, read-only FS) + `caddy` (80/443) |
| Proxy | `deploy/Caddyfile` | automatic HTTPS for `$DOMAIN`, gzip/zstd, HSTS, Content-Security-Policy and other security headers, immutable cache for `/assets/*` |

## 1. Prepare a fresh Ubuntu server (22.04 / 24.04)

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER" && newgrp docker
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw allow 443/udp
sudo ufw --force enable
```

DNS: point an `A` (and `AAAA`, if the server has IPv6) record of your domain to the server **before** the first start — Caddy needs it for the ACME challenge.

## 2. Start

```bash
git clone <repository-url> voltaic-supply && cd voltaic-supply
DOMAIN=shop.example.com docker compose -f deploy/docker-compose.yml up -d --build
docker compose -f deploy/docker-compose.yml ps        # storefront must be "healthy"
curl -I https://shop.example.com/
```

To avoid typing `DOMAIN` every time, put `DOMAIN=shop.example.com` into `deploy/.env` (git-ignored).

## 3. Update

```bash
git pull
docker compose -f deploy/docker-compose.yml up -d --build
docker image prune -f
```

## 4. Live backend mode (optional)

Mock mode is the default. To connect the live store, create `.env` in the repo root with SHOPIFY_STORE_DOMAIN, SHOPIFY_STOREFRONT_TOKEN, SHOPIFY_STOREFRONT_TOKEN_TYPE (see `.env.example`), uncomment `env_file: ../.env` in `deploy/docker-compose.yml` and run `up -d` again. Never commit `.env`.

## Local check without a domain

```bash
docker build -t voltaic-supply:local . && docker run --rm -p 5185:3000 voltaic-supply:local     # http://localhost:5185
DOMAIN=localhost HTTP_PORT=5187 HTTPS_PORT=5188 docker compose -f deploy/docker-compose.yml up -d --build
curl -k https://localhost:5188/
```

## Troubleshooting

- `docker compose logs caddy` — certificate errors usually mean DNS does not point to the server yet or port 80/443 is blocked.
- Content-Security-Policy violations show in the browser console; extend the policy in `deploy/Caddyfile` when you add a third-party script (analytics, chat).
- Caddy keeps certificates in the `caddy_data` volume; do not delete it on updates (Let's Encrypt rate limits).
