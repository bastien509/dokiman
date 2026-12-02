# @dokiman/web
Status: stub (Step 1). The UI is not built yet; it waits for the visual design (Step 4).

One deployable: a Hono API and a React + Vite SPA served as a PWA at https://dokiman.amah.ai.

- `server/` (planned): public registry and revocation logs, vault and share-link ciphertext storage. It never decrypts anything and never accepts a private key.
- `src/` (planned): wallet, verifier (`/v`), share view (`/s/:id`), demo issuer portal (`/issuer`), registry page, country checklists, security page. i18n catalogs for English (default), Kreyòl, French and Spanish.
- `public/` (planned): PWA manifest, service worker, icons.
- `test/` (planned): API tests, i18n key parity, axe-core accessibility checks.
