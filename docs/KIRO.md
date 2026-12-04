# How Dokiman was built with Kiro

Every claim below points to a file in this repo or a dated entry in the [Kiro journal](kiro-journal.md). Where something was not observed, this page says so.

## The strategy in one paragraph

Dokiman's users have lost their documents and are often cheated by people who overpromise, so the AI that builds it must not overpromise either. We therefore gave Kiro the rules before the code: four steering files, with an honesty file that forbids unsupported claims; a spec in EARS form whose IDs the tasks and tests cite; and machine-checkable invariants (property tests, shared test vectors) so that nothing depends on trusting the AI's word. Kiro then built the parts where correctness matters most: the cryptographic core, its tests, and the Kiro Crew app that signs records. The last pass turned Kiro on its own output: hooks rerun the tests on every save, an MCP server lets Kiro check records against the live registry, and a custom agent reviewed our wording against the honesty rules.

## Kiro IDE, CLI, Web, Crew

| Surface | Used for | Evidence |
|---|---|---|
| **Kiro IDE** (agent sessions) | steering, spec, the core engine and its tests, the Kiro Crew app, hooks, MCP server, custom agent, docs | the [journal](kiro-journal.md) entries not marked "Claude Code" |
| **Kiro Crew** | the product's issuer desk is a Kiro Crew app: scaffolded with `kirocrew app init`, installed with `kirocrew app install`, trusted and run in the dashboard; `kirocrew agent validate` and `spawn run` for the custom agent | [`crew-app/`](../crew-app), [`app.json`](../crew-app/app.json), screenshot `docs/img/desk-in-kiro-crew.png` |
| Kiro CLI, Kiro Web | not used | |

**How they differed.** The IDE is where Kiro designs and writes; Kiro Crew is where a Kiro-built app *runs* for an end user. Crew imposed real constraints we had to design for: every request to the app's backend carries a gateway HMAC that our backend verifies with Kiro Crew's own function; the keystore folder is declared in `credentialMasks` so Kiro Crew hides it from other sandboxed processes; third-party apps need explicit trust; outbound HTTP must be declared (`permissions.network`). A record signed in the real Kiro Crew dashboard checks **Valid** on https://dokiman.amah.ai.

## Spec-driven development

- **Structure:** [`.kiro/specs/dokiman/`](../.kiro/specs/dokiman): **88** EARS requirements with IDs (`REC-4`, `VER-7`, `DSK-3`...), a design with 15 numbered sections, and **41** tasks tiered P0/P1/P2 because the deadline was shared with another project. Tests name the requirement they cover.
- **The spec caught what code alone would not.** Writing `issue.ts` exposed a circular design: witnesses signed the card, but the card held the digest of the body that holds their signatures. The fix went into the spec first (REC-9, design 2.2), then the code.
- **The spec kept up with reality.** Founder decisions (two extra verdicts, the PBKDF2 choice, the category) were written into the spec and steering the same day. Kiro's own spec checker flagged 7 missing sections in `design.md`; we restructured it into the standard format with a script that moved every line without retyping it.
- **Compared with vibe coding:** the website was built outside Kiro, from the spec but without its task-by-task loop and property tests. The honesty review (which read text, not code) found 14 of its 18 problems in that part (and one more that touched both), including both high-severity ones. The spec-first core instead had its invariants written down before any code, and each one is enforced by a property test.

## Steering

[`.kiro/steering/`](../.kiro/steering): `product.md`, `tech.md`, `structure.md`, `honesty.md`, all `inclusion: always` (202 lines). After each file was written, the session received it back as injected rules (observed, journal Step 1).

**The strategy that made the biggest difference: steering as a set of testable rules, not style advice.** `honesty.md` lists what a verdict means and does not mean, forbidden words, required sentences for each trust level, and "if a sentence cannot be traced, it is removed". Effects we can point to:
- Kiro removed an unsourced claim from the README and reported hooks as "not observed" until they really fired.
- `tech.md` listed the 8 invariants before any code existed; each became a fast-check property.
- The rules were precise enough to hand to a reviewer agent, which found 18 violations.

## Agent hooks

Two hooks created with `createHook`, committed in [`.kiro/hooks/`](../.kiro/hooks), both run through [`scripts/hook-run.mjs`](../scripts/hook-run.mjs), which appends each firing (with Kiro's event) to `logs/hooks.log`:

| Hook | Trigger | What it runs |
|---|---|---|
| `core-tests-on-save` | `PostFileSave` on `packages/core/src` | the whole core suite with fast-check capped at 50 runs: 36 s instead of 208 s |
| `checklist-allowlist-on-save` | `PostFileSave` on `data/checklists` | the test that every official link is on its country's allowlist |

**Observed firing on 3 Dec 2026:** `core-tests-on-save` at 00:25:58 UTC (105 passed) and `checklist-allowlist-on-save` at 00:27:34 UTC (9 passed), each with Kiro's `PostFileSave` event. The checklist hook was created *before* the test existed and was written to report "no test file" as a failure, so it could never pass silently.

## MCP

[`packages/mcp-registry`](../packages/mcp-registry) is our own stdio MCP server, `dokiman-registry`, with three read-only tools: `decode_record`, `verify_record`, `registry_status`. It downloads the live registry and revocation logs, replays every hash link and operator signature against a **pinned** operator key, and only then runs the same `verify()` the website uses.

- **What it enables:** during development Kiro can ask "is this record valid on the live registry, and why?" and get the real verdict, without a browser and without trusting the site's own answer. A tampered registry gives an error, never a verdict.
- **Tests:** 9, with a real MCP client over the SDK's in-memory transport. A separate MCP client process ran it over stdio against https://dokiman.amah.ai: all four demo records got their expected verdicts.
- **It found a bug on its first live run:** bodies served as JSON objects came back `UNREADABLE`, because the tool passed them on as non-canonical text. Fixed and tested.
- **Observed from inside Kiro (4 Dec 2026, 20:13 UTC):** with the server registered in [`.kiro/settings/mcp.json`](../.kiro/settings/mcp.json) (written by the founder; Kiro's permission rules do not let the agent write that folder), Kiro called `verify_record` three times against https://dokiman.amah.ai, with the operator key pinned (registry seq 6): the reconstructed transcript with its body, **VALID**, `RECONSTRUCTED`, body checked; the revoked diploma, **REVOKED**, reason `RECORD_REVOKED` (superseded, revocation seq 0); the same transcript with Pharmacologie changed from 13/20 to 19/20, **ALTERED**, reason `BODY_DIGEST`, and no "institution-confirmed" in the presentation.

## Custom agents

[`.kiro/agents/dokiman-honesty-reviewer.json`](../.kiro/agents/dokiman-honesty-reviewer.json): a read-only reviewer (tools `fs_read`, `grep`, `glob`; steering files as resources) that checks the README, UI text, checklists and research against `honesty.md` and reports file, line, broken rule and fix.

- `kirocrew agent validate`: "Checked 1 agent spec(s): 0 problem(s)."
- **First run, outside Kiro Crew:** Kiro Crew could not start it at first: it needs 3 GB of free memory and the machine had 1.1 to 2.9 GB. We did not lower Kiro Crew's safety threshold. Kiro ran the same instructions word for word in a clean sub-agent instead.
- **Second run, inside Kiro Crew (observed, 4 Dec 2026):** with 4.6 GB free, `kirocrew spawn run --async --agent dokiman-honesty-reviewer` spawned subagent `9e9cb62a503b4f67` at 20:23 UTC. Kiro Crew held it at *waiting for spawn approval* until it was approved in the dashboard, then ran it: 15 turns, last tool Grep Search, 2 min 29 s, 2.60 credits, result delivered to `~/.kiro/crew/subagents/9e9cb62a503b4f67/result.txt` (16,236 bytes). On the already-fixed repo it reported **20 new findings** (1 high, 7 medium, 12 low). The high one: the README's Inspiration said a university can check that diplomas are *real*, which is exactly what Valid does not mean. It also caught TPS research claims that its listed sources do not support, and a passport requirement for Chile that `research.md` does not name. It noted it could not see line numbers because Kiro Crew runs the agent in its own workspace, outside the repo, so it cited sections and keys.
- **Impact:** 18 findings (2 high, 7 medium, 9 low), fixed in commit `db69a85`. The two high ones: the checklist page marked any wallet record, even an altered or revoked one, as covering a requirement for an apostilled document; and the security page claimed a server takeover could not expose papers, which contradicts the served-code risk.

## Property-based testing

8 fast-check properties, 1,000 runs each, in [`packages/core/test`](../packages/core/test), for the requirements where a counterexample would be a security failure:

| # | Property | Requirements |
|---|---|---|
| 1 | sign then verify is Valid; any changed byte of envelope, link or body is never Valid | REC-4, VER-3 |
| 2 | canonical encoding is stable; key order and whitespace never change the bytes | REC-3, DSK-3 |
| 3 | vault round trip; wrong passphrase, flipped byte or moved item fails | VLT-1..6 |
| 4 | log edits, removals, inserts, reorders fail at that entry; a rewrite is a fork | REG-1..5 |
| 5 | a trust level cannot be upgraded; `DECLARED` is never institution-confirmed | REC-9, VER-12 |
| 6 | revocation wins; rotation keeps earlier records Valid | VER-5, VER-6 |
| 7 | `verify()` returns one verdict for any input and never throws | VER-1, VER-2 |
| 8 | every issued record's QR link fits 900 characters and decodes to the same bytes | QR-2, QR-3 |

**What they caught that example tests missed:**
- **Property 8 found a real gap.** Field caps count characters, not bytes, so a card full of emoji produced a 2,144-character link, far over the QR limit. The issuer now refuses such cards (`CARD_TOO_LARGE`) in both TypeScript and Python, and the property checks that its generator reaches both sides of the limit.
- **The shared-vector generator's self-check found a cross-language difference:** `{"a":1.0}` is the integer 1 in JavaScript and a float in Python. The vectors now pin exact texts, which both languages must reject.
- **Property 7 failed on its first run** with counterexample `undefined`. It was a test bug ("no body offered" is legitimately Valid), and it is recorded as such.
- On top of the properties, an exhaustive sweep flips all 8 bits of every byte of three records; none stays Valid.

## Kiro powers

Not used. None were installed on this machine.

## Experiments: what we learned about Kiro itself

- `createHook` said hooks become active "on the next session start", but both fired in the same session. Edits made by a script did **not** fire them: only Kiro's own file tools raise `PostFileSave`.
- Kiro Crew's `spawn run --agent` only reads `~/.kiro/agents/`, not the repo's `.kiro/agents/`.
- `kirocrew app update` is not available on native Windows; the dashboard's **Sync** updates an app and keeps its trust, while uninstall plus install would drop it (we read Kiro Crew's own `manager_uninstall.py` before deciding).
- We read Kiro Crew's `proxy_auth.py` and `credential_masks.py` to secure the desk with the host's own checks instead of guessing.
- A layout test drives the desk page in headless Chrome with a stand-in for the dashboard's `Card`, after a real-use bug (sections squeezed by `overflow: hidden`) that unit tests could not see.

## What Kiro did not do

Claude Code (not a Kiro surface) built the website and API (`apps/web`), the demo data, the checklists, the research and the deployment, following Kiro's spec and steering. By lines added, about 57% of the repo is Kiro's work. Everything Kiro did not do, or did not observe, is marked in the [journal](kiro-journal.md).
