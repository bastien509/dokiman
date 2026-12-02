# @dokiman/core
Status: stub (Step 1). Nothing is implemented yet.

The pure engine used by the web app, the API and the tests. No network, no file system, no clock and no randomness of its own: callers pass `now`, keys and a random source in.

Planned modules (see `.kiro/specs/dokiman/design.md`):
- `canonical`: restricted canonical JSON (sorted ASCII keys, NFC strings, integers only).
- `record`: zod schemas for `DIPLOMA`, `TRANSCRIPT`, `BIRTH_CERTIFICATE` and the trust levels `ISSUED`, `RECONSTRUCTED`, `DECLARED`.
- `envelope`, `sign`: Ed25519 signing and the QR envelope.
- `verify`: verdicts `VALID`, `ALTERED`, `REVOKED`, `UNKNOWN_ISSUER`, `UNREADABLE`.
- `log`: hash-chained append-only log, used for the issuer registry and the revocation list.
- `vault`: passphrase KDF, key wrapping, AES-256-GCM items.
- `checklist`: country checklist model and matching against a wallet index.

Planned folders: `src/`, `test/` (Vitest + fast-check, the 8 invariants in `.kiro/steering/tech.md`), `test-vectors/` (JSON vectors that `crew-app` must also pass).
