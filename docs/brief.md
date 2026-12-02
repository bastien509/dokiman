# Dokiman — project brief (Kiroween 2026, project 3)

Dokiman is a verifiable document wallet for Haitians. Gangs burned schools and archives in Haiti, so students and families lost diplomas, transcripts and birth records. Migrants cannot prove who they are or what they studied, so they cannot get legal status, a job or a university place abroad, and they pay intermediaries ("buscones") who often cheat them.

## Product (no AI inside the product, only deterministic code)

1. **Issuer portal.** A school or civil registry signs digital records (diploma, transcript, birth certificate) with Ed25519. Every record carries one of three trust levels, always shown:
   - `ISSUED`: issued by the institution from its own records.
   - `RECONSTRUCTED`: rebuilt from surviving evidence (photos of report cards, a professor's grade sheet) and confirmed by the institution.
   - `DECLARED`: self-declared by the holder with 2 witnesses; never presented as institution-confirmed.
2. **Wallet (phone PWA).** The holder keeps records and ID scans in a vault encrypted in the browser (AES-GCM, key derived from a passphrase). The server only stores ciphertext and can never read it.
3. **Verifier.** Scan a QR and see Valid / Altered / Revoked, offline from the signed payload, plus an online check against the issuer registry and the revocation list.
4. **Issuer registry.** An append-only, hash-chained log of institution public keys (add, rotate, revoke), so a key change is visible to everyone.
5. **Country checklists** (Dominican Republic, Chile, Brazil, Canada, United States): which documents each process needs and which ones the holder already has. Official links only. Never legal advice.

## Business

- Migrants: a small monthly plan (vault, checklists, unlimited verification links).
- Schools and registries: pay per student to digitize records and keep a copy safe outside Haiti.
- Verifiers (universities, employers, agencies): pay per verification.

## Stack

- TypeScript npm workspaces, like our Facturastein project: `packages/core` (crypto, schemas, trust levels, registry log), `apps/web` (Hono API + React/Vite SPA).
- `crew-app/`: a Kiro Crew app (app.json, Python backend, ui) that is the issuer desk inside Kiro Crew.
- UI: English default, plus Kreyòl, French and Spanish.
- Demo data is synthetic and marked DEMO everywhere. No real people.
- No purple in the design. The visual design is chosen separately.
- Deploy target: https://dokiman.amah.ai (VPS, nginx + PM2).

## Design (chosen by the founder: "A · Archive paper")

Warm and human, like an official archive that survived. Paper background `#F4EDE0`, card paper `#FFFDF8`, hairline `#D8CBB2`, ink navy `#1B2A44`, muted ink `#6B5E48`, seal red `#B0302B` (the round rotated stamp that shows the trust level: ISSUED / RECONSTRUCTED / DECLARED), valid green `#9FD3A8` on navy. Serif headings (Georgia-like), sans body. Dark mode keeps a dark ink background with paper-colored text. No purple anywhere.

## First Kiro task

Create `.kiro/steering` (product, tech, structure, honesty rules), a spec in `.kiro/specs/dokiman` (EARS requirements, design, tasks), the repo folder structure with README stubs, and a `docs/kiro-journal.md` entry. Do not build the UI yet.
