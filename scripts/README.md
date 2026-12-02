# Scripts
Status: stub (Step 1). None written yet.

Planned:
- `gen-demo-keys.mjs`: DEMO operator and issuer keys into the ignored `.secrets/` folder.
- `seed-demo.mjs`: DEMO registry, revocation log and records for the demo story.
- `check-honesty.mjs`: fails on forbidden claims (see `.kiro/steering/honesty.md`), on AI calls in product code, on demo records without `demo: true`, and if `.kiro` is ignored.
- `scan-secrets.mjs`: fails on private keys or `.env` content in tracked files.
