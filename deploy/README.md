# Deploy

Live: **https://dokiman.amah.ai** (deployed 2026-12-02 by Claude Code, not a Kiro surface).

One Node process serves the built SPA and the API (`apps/web/server/index.ts`, Hono on `127.0.0.1:4095`) as a **single PM2 instance**, because it is the only writer of the append-only logs. nginx terminates TLS (Let's Encrypt) and proxies everything to it. The app itself sends the CSP and security headers, so they are the same in dev and production. Server data lives in `var/` (outside the web root, never committed); the operator key lives in `.secrets/` (never committed).

## Files

| File | What |
|---|---|
| `nginx/dokiman.amah.ai.conf` | the nginx site as deployed (certbot added the TLS lines) |
| `ecosystem.config.cjs` | PM2 app `dokiman`: Node 22, `PORT=4095`, `DOKIMAN_SECRETS`, `DOKIMAN_DATA` |

## Steps (what was run)

1. DNS: `dokiman` A/AAAA records for `amah.ai` pointing to the VPS.
2. nginx: `deploy/nginx/dokiman.amah.ai.conf` into `/etc/nginx/sites-available/`, symlink, `nginx -t`, reload, then `certbot --nginx -d dokiman.amah.ai --redirect --hsts`.
3. Build on Windows (Vite's native binding in the Windows lockfile does not build on Linux):
   ```bash
   npm ci
   npm run build -w @dokiman/web   # writes the operator public key into the bundle first
   ```
   The build needs `.secrets/operator.pub`. Start the server once (`npm run start -w @dokiman/web`) to create the operator key, and copy the **same** `.secrets/operator.key` to the server, so the key built into the app matches the one that signs the logs.
4. Copy the repo without `node_modules`, `.secrets`, `var`, `.git` to `/var/www/dokiman`, copy `operator.key` into `/var/www/dokiman/.secrets/` (`chmod 600`), then on the server:
   ```bash
   npm ci
   pm2 start deploy/ecosystem.config.cjs && pm2 save
   curl -s http://127.0.0.1:4095/api/health
   ```
   On first start the server seeds the DEMO registry (3 DEMO institutions, 4 keys, one rotation) and one DEMO revocation.

## Updating

Rebuild `apps/web/dist` locally, copy the changed files, `pm2 restart dokiman`. The server reads `index.html` at start, so a restart is needed after every build. `var/` survives updates; deleting it re-seeds the DEMO registry with a new history (every cached copy in a browser will then report a fork, which is the intended behaviour).

## Backups

`var/` holds append-only JSONL logs and ciphertext blobs only; copying the folder is a consistent backup.
