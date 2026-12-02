# @dokiman/core
Status: Step 2. Engine and property tests written and passing (`npm test`, 93 tests). Not yet used by any app.

The pure engine used by the web app, the API and the tests. No network, no file system, no clock and no randomness of its own: callers pass time, keys and a random source in. Runs in Node 20+ and in browsers (WebCrypto).

| module | what |
|---|---|
| `canonical.ts` | restricted canonical JSON: sorted ASCII keys, NFC strings without control characters, safe integers only, no floats or nulls |
| `bytes.ts` | UTF-8, hex, strict base64url (one text form per byte string) |
| `crypto.ts` | Ed25519 via `@noble/curves` (strict RFC 8032, `zip215: false`), SHA-256, key IDs, domain-separation contexts |
| `record.ts` | zod schemas: `DIPLOMA`, `TRANSCRIPT`, `BIRTH_CERTIFICATE`; trust levels `ISSUED`, `RECONSTRUCTED`, `DECLARED` and their rules; record body |
| `envelope.ts` | QR envelope v1 and the `https://dokiman.amah.ai/v#...` link |
| `issue.ts` | `issueRecord()`, witness signatures, body digest |
| `log.ts` | append-only hash-chained log, operator and issuer signatures, signed heads, `replay()` with fork detection |
| `registry.ts` | registry ops (`ISSUER_ADD`, `KEY_ADD`, `KEY_ROTATE`, `KEY_REVOKE`) and revocations (`RECORD_REVOKE`) |
| `verify.ts` | `verify()`: `VALID`, `ALTERED`, `REVOKED`, `UNKNOWN_ISSUER`, `UNREADABLE`, never throws |
| `describe.ts` | `describeResult()`: what the UI may show (trust notices, no issuer name on `DECLARED`) |
| `vault.ts` | PBKDF2-SHA256 600,000, HKDF, wrapped data key, AES-256-GCM items with AAD, passphrase change |

Tests (`test/`, Vitest + fast-check, 1,000 runs per property; `FC_RUNS` lowers it for on-save hooks only): properties 1 to 7 from `.kiro/steering/tech.md`. Property 8 (QR size) belongs to task T2.9 and is not written yet.

`test-vectors/dokiman-v1.json`: shared vectors for the Python desk (`crew-app`). Regenerate with `npm run vectors` after a deliberate format change; `test/vectors.test.ts` fails if the file and the code disagree. The keys in it are public test keys for DEMO data only.
