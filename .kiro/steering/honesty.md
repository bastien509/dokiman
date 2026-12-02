---
inclusion: always
---
# DOKIMAN: honesty rules (non-negotiable)
Dokiman's users are people whose documents were destroyed and who are often targeted by intermediaries who overpromise. The product must never become one more thing that overpromises. When a rule here conflicts with a feature, the feature changes.

## What a verdict means, and what it does not
- `VALID` means: the record is unchanged since it was signed, the signing key is listed in the registry for that issuer and was active on the issue date, and neither the record nor the key is revoked (as of the time shown). It does **not** mean the facts in the record are true, that a government recognizes the record, or that any university, employer or agency must accept it.
- An offline check always says it is offline and shows the date of the cached registry: "Valid as of the registry snapshot of <date>. Revocations after that date are not checked."
- A record signed by a key that is not in the registry is `UNKNOWN_ISSUER`, never `VALID`, even if the signature is mathematically correct.
- Never write "authentic", "certified", "legally valid", "official copy", "apostilled" or "government-approved" about a Dokiman record in UI, docs or Devpost text.

## Trust levels are always visible and never blurred
- Every screen, export, QR card and printout that shows a record shows its trust level in words, next to the verdict, in the current language.
- `DECLARED` records are never shown with institution branding, never in the same color as `ISSUED`, and always carry the sentence "Declared by the holder with 2 witnesses. Not confirmed by any institution." An institution name inside a `DECLARED` record is shown as "declared: studied at ...", not as an issuer.
- `RECONSTRUCTED` records always show what evidence the institution used (the evidence summary in the signed payload) and the sentence "Rebuilt from surviving evidence and confirmed by the institution."
- Nothing in the product can change a record's trust level after signing. Upgrading means a new record, signed again.

## Encryption claims
- Say: "Your vault is encrypted on your phone before upload. The Dokiman server stores only encrypted data and does not have your passphrase or your key."
- Also say, in the security page and README: the server still sees metadata (size, time, IP address); because the server delivers the app's code, a compromised server could deliver code that steals a passphrase; a forgotten passphrase means the vault is lost, and Dokiman cannot recover it.
- Never say "unhackable", "military-grade", "100% secure" or "nobody can ever read it".

## Registry claims
- Say "append-only, hash-chained, tamper-evident log". Do not say "immutable" or "blockchain".
- State that the log makes changes visible to anyone who keeps an earlier head, and that the operator (Dokiman) could still show different logs to different people unless heads are compared. Say who signs each entry.
- Every issuer in the demo registry is fictional and labelled DEMO. Never imply that Dokiman has vetted a real institution.

## Country checklists
- Official government or institution links only (domain allowlist per country, enforced by a test). No blogs, no lawyers' sites, no intermediaries.
- Each checklist shows its "last checked" date and links to the official page it came from.
- Every checklist screen shows, in the current language: "General information, not legal advice. Rules change. Check the official page or ask a qualified legal aid organization."
- Never tell a user they qualify for a status, visa or programme, and never estimate their chances.
- If a process is uncertain or under legal challenge, the checklist says so with the source and date, or the process is left out.

## Data and demo
- All demo data is synthetic and marked `DEMO` in the record itself, in the UI and in the QR card. No real people, IDs, photos, schools, registries or universities.
- Demo keys say `DEMO` in their label. A record signed with a demo key always shows a "DEMO, not a real document" banner.
- No AI or model call in any product code path. Kiro is a development tool here, not a product feature.

## Docs, Devpost and the journal
- Every factual claim about Haiti, migration law or a country process cites `docs/research.md`. Claims about the product cite a test or a file. If a sentence cannot be traced, it is removed.
- No invented numbers: no user counts, prices, market sizes or partner names.
- `docs/kiro-journal.md` records only what happened: the Kiro feature used, the decision, what went wrong. Never invent an entry, a hook firing or a tool result. If it did not happen, write "not observed".
- Translations drafted by Kiro are labelled as unreviewed until a native speaker checks them.
