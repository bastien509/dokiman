# Deploy
Status: stub (Step 1). Written in Step 5.

Target: https://dokiman.amah.ai on a VPS. nginx serves the built SPA, sets TLS, CSP and security headers, and proxies `/api` to the Hono server, which runs as a single PM2 instance (one writer for the append-only logs). Server data lives in `var/`, outside the web root, and is never committed.

Planned files: `nginx/dokiman.conf`, `ecosystem.config.cjs`, and the step-by-step deploy notes.
