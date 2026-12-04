# Country checklists
One JSON file per country: `do.json` (Dominican Republic), `cl.json` (Chile), `br.json` (Brazil), `ca.json` (Canada), `us.json` (United States). Format in `.kiro/specs/dokiman/design.md`, section 10; sources in `docs/research.md`, section R2.

Rules (from `.kiro/steering/honesty.md`):
- Official government or institution links only. A test fails on any host outside the country's allowlist. Pages not published by a government (a university, UNHCR) carry `sourceKind` and are labelled as such.
- Every country file has a `lastChecked` date, shown with each process, and every process cites its row in `docs/research.md`.
- A document is listed only if the source names it; when the source does not list documents, the process links to the source only.
- Uncertain or litigated processes are marked `uncertain` with a dated, sourced note, or left out.
- The Kreyòl, French and Spanish text in these files was drafted by AI and is not yet reviewed by a native speaker; the site shows its "translation not reviewed" notice in those languages.
- General information, not legal advice.