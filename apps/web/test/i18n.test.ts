import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// I18N-2: the four catalogs have exactly the same keys; non-English strings are marked
// needsReview until a native speaker checks them (honesty.md).
const dir = resolve(dirname(fileURLToPath(import.meta.url)), "../src/i18n");
const load = (l: string) => JSON.parse(readFileSync(resolve(dir, `${l}.json`), "utf8")) as Record<string, unknown>;

describe("i18n catalogs", () => {
  const en = load("en");
  for (const l of ["ht", "fr", "es"]) {
    it(`${l} has the same keys as en, each marked needsReview`, () => {
      const cat = load(l);
      expect(Object.keys(cat).sort()).toEqual(Object.keys(en).sort());
      for (const [k, v] of Object.entries(cat)) {
        expect(v, k).toMatchObject({ text: expect.any(String), needsReview: true });
        expect((v as { text: string }).text.length, k).toBeGreaterThan(0);
      }
    });
  }
  it("has a message for every verdict, trust level and reason that describeResult can produce", () => {
    const needed = [
      ...["VALID", "ALTERED", "REVOKED", "UNKNOWN_ISSUER", "UNREADABLE"].flatMap((v) => [`verdict.${v}`, `verdict.${v}.sub`]),
      ...["ISSUED", "RECONSTRUCTED", "DECLARED"].map((t) => `trust.${t}`),
      "trust.RECONSTRUCTED.notice",
      "trust.DECLARED.notice",
      "trust.DECLARED.witnessesNotChecked",
      "verify.offlineSnapshot",
    ];
    for (const k of needed) expect(en[k], k).toBeTypeOf("string");
    const reasons = readFileSync(resolve(dir, "../../../../packages/core/src/verify.ts"), "utf8").match(/\| "([A-Z_]+)"/g) ?? [];
    for (const r of reasons.map((x) => x.slice(3, -1))) expect(en[`reason.${r}`], r).toBeTypeOf("string");
  });
});
