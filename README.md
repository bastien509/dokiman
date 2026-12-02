# Dokiman
Status: Step 1 (steering, spec, folder structure). No code yet.

Dokiman ("document" in Haitian Creole) is a verifiable document wallet for Haitians. A school or civil registry signs digital records, the holder keeps them in a vault encrypted on their phone, and anyone can scan a QR code to check whether a record is valid, altered or revoked, and which trust level stands behind it: `ISSUED`, `RECONSTRUCTED` or `DECLARED`.

Built for Kiroween 2026. All data in this repo is synthetic and marked DEMO.

## What Dokiman does not claim
A valid check means the record is unchanged and was signed by a key the registry lists for that issuer. It does not mean a government, university or employer recognizes the record. Country checklists are general information with official links, not legal advice. Full rules: [`.kiro/steering/honesty.md`](.kiro/steering/honesty.md).

## Layout
| path | what |
|---|---|
| `packages/core` | crypto, schemas, trust levels, verdicts, registry log, vault format |
| `apps/web` | Hono API + React/Vite PWA (wallet, verifier, issuer portal, registry, checklists) |
| `crew-app` | `dokiman-desk`, the issuer desk as a Kiro Crew app |
| `data/checklists` | official-link checklists for DO, CL, BR, CA, US |
| `data/demo` | synthetic DEMO issuers, holders and records |
| `deploy`, `scripts` | deployment and helper scripts |
| `.kiro/` | steering, spec, hooks, agents |
| `docs/` | brief, Kiro journal, research |

Spec: [`.kiro/specs/dokiman/`](.kiro/specs/dokiman/). Journal: [`docs/kiro-journal.md`](docs/kiro-journal.md).

## Licence
MIT, copyright (c) 2026 Petiht. See [`LICENSE`](LICENSE).
