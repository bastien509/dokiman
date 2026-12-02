# Country checklists
Status: stub (Step 1). No checklist content yet; it comes from the Step 1b research in `docs/research.md`.

One JSON file per country: `do.json` (Dominican Republic), `cl.json` (Chile), `br.json` (Brazil), `ca.json` (Canada), `us.json` (United States). Format in `.kiro/specs/dokiman/design.md`, section 10.

Rules (from `.kiro/steering/honesty.md`):
- Official government or institution links only. A test fails on any host outside the country's allowlist.
- Every process has a `lastChecked` date and a reference to `docs/research.md`.
- Uncertain or litigated processes are marked `uncertain` with source and date, or left out.
- General information, not legal advice.
