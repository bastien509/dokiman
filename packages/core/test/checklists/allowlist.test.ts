import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checklistProblems, checklistSchema, hostAllowed, matchChecklist } from "../../src/index.js";

// T2.11 (CHK-2, CHK-3): every checklist file parses, and every official link is on its
// country's allowlist. The Kiro hook "checklist-allowlist-on-save" runs this file.
const dir = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../data/checklists");
const files = readdirSync(dir).filter((f) => f.endsWith(".json"));

describe("country checklists", () => {
  it("has the five countries", () => {
    expect(files.sort()).toEqual(["br.json", "ca.json", "cl.json", "do.json", "us.json"]);
  });

  for (const f of files) {
    it(`${f} is valid and uses allowlisted official links only`, () => {
      const raw = JSON.parse(readFileSync(resolve(dir, f), "utf8"));
      expect(checklistProblems(raw)).toEqual([]);
      expect(raw.country.toLowerCase() + ".json").toBe(f);
    });
  }

  it("rejects look-alike and non-https hosts", () => {
    expect(hostAllowed("https://www.canada.ca/x", ["canada.ca"])).toBe(true);
    expect(hostAllowed("https://canada.ca.evil.example/x", ["canada.ca"])).toBe(false);
    expect(hostAllowed("https://notcanada.ca/x", ["canada.ca"])).toBe(false);
    expect(hostAllowed("http://www.canada.ca/x", ["canada.ca"])).toBe(false);
    expect(hostAllowed("not a url", ["canada.ca"])).toBe(false);
  });

  it("flags a link that leaves the allowlist", () => {
    const raw = JSON.parse(readFileSync(resolve(dir, "ca.json"), "utf8"));
    raw.processes[0].officialUrl = "https://visa-help.example.com/canada";
    expect(checklistProblems(raw).join(" ")).toMatch(/not on the allowlist/);
  });

  it("matches wallet documents to a process", () => {
    const c = checklistSchema.parse(JSON.parse(readFileSync(resolve(dir, "ca.json"), "utf8")));
    const eca = matchChecklist(c, new Set(["DIPLOMA"])).find((m) => m.processId === "ca-eca")!;
    expect(eca.have).toEqual(["DIPLOMA"]);
    expect(eca.missing).toEqual(["TRANSCRIPT"]);
  });
});
