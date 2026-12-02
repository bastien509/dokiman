---
inclusion: always
---
# DOKIMAN: repository structure
The workspace root (`dokiman/`) is the repo root. npm workspaces: `packages/*`, `apps/*`. `crew-app/` is outside the npm workspaces (Python backend; its `ui/` has its own `package.json`).
```
.
├── .kiro/                       committed, never ignored (hackathon rule)
│   ├── steering/                product.md, tech.md, structure.md, honesty.md
│   ├── specs/dokiman/           requirements.md, design.md, tasks.md
│   ├── hooks/                   agent hooks (created with createHook)
│   └── agents/                  custom agent definitions (JSON)
├── packages/
│   └── core/                    @dokiman/core: canonical encoding, Ed25519 sign/verify,
│       ├── src/                 record schemas, trust levels, verdicts, QR card codec,
│       ├── test/                registry and revocation logs, vault format, checklist model
│       └── test-vectors/        shared JSON vectors, also read by crew-app's pytest
├── apps/
│   └── web/                     @dokiman/web
│       ├── server/              Hono API: registry, revocations, vault blobs, share links
│       ├── src/                 React SPA: wallet, verifier, demo issuer portal,
│       │                        registry viewer, checklists; i18n catalogs (en, ht, fr, es)
│       ├── public/              PWA manifest, service worker, icons
│       └── test/
├── crew-app/                    Kiro Crew app "dokiman-desk" (issuer desk)
│   ├── app.json
│   ├── backend/server.py        stdlib HTTP server + cryptography (Ed25519), local keystore
│   ├── ui/                      page served inside the Kiro Crew dashboard
│   └── tests/                   pytest, including the shared test vectors
├── data/
│   ├── checklists/              one JSON per country (do, cl, br, ca, us): official links only
│   └── demo/                    synthetic issuers, holders, records; every one marked DEMO
├── deploy/                      nginx site config, PM2 ecosystem file, deploy notes
├── scripts/                     gen-demo-keys, seed-demo, check-honesty, scan-secrets
├── docs/
│   ├── brief.md                 the project brief (source of the scope)
│   ├── kiro-journal.md          real dev journal
│   ├── research.md              sources for every factual claim (Step 1b)
│   ├── KIRO.md                  answers to the Kiro questions in the rules (Step 5)
│   ├── DEVPOST.md               submission text (Step 5)
│   └── demo-script.md           under-3-minute video script (Step 5)
├── README.md
├── LICENSE                      open-source licence (holder to be confirmed)
└── .gitignore                   must never list .kiro
```
Ignored and never committed: `.secrets/` (demo keys), `var/` (server data: logs, blobs), `node_modules/`, `dist/`, `.env*`.

## Dependency direction
`apps/web` depends on `@dokiman/core`. `core` depends on nothing in this repo. `crew-app` does not import TS code; it re-implements the small signing surface in Python and is held to `core` by the shared test vectors in `packages/core/test-vectors/`. The web API calls `core` functions directly.

## Package names
`@dokiman/core`, `@dokiman/web`. Kiro Crew app name: `dokiman-desk`.

## Where things go
- A rule about records, trust levels, verdicts, the logs or the vault: code and property test in `core`; a new vector in `test-vectors/` if `crew-app` must agree.
- A country process: `data/checklists/<cc>.json`, every link's host in that country's allowlist, source and check date in `docs/research.md`.
- New UI text: all four catalogs in the same change; non-English strings start as `needsReview: true`.
- A new Kiro feature used: a dated entry in `docs/kiro-journal.md` and, from Step 5, a line in `docs/KIRO.md`.
- Generated keys and server data go only in ignored folders.
