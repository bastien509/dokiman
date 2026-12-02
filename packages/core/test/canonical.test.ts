import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { canonicalize, fromBase64url, isCoreError, parseCanonical, toBase64url } from "../src/index.js";
import { runs, textArb } from "./helpers.js";

const keyArb = fc.stringMatching(/^[A-Za-z][A-Za-z0-9_]{0,10}$/);
const { value: valueArb } = fc.letrec((tie) => ({
  value: fc.oneof(
    { depthSize: "small", maxDepth: 4 },
    textArb(20),
    fc.maxSafeInteger(),
    fc.integer({ min: -1000, max: 1000 }),
    fc.boolean(),
    fc.array(tie("value"), { maxLength: 4 }),
    fc.dictionary(keyArb, tie("value"), { maxKeys: 5 }),
  ),
}));

function shuffleKeys(v: unknown, seed: number): unknown {
  if (Array.isArray(v)) return v.map((x, i) => shuffleKeys(x, seed + i));
  if (v && typeof v === "object") {
    const entries = Object.entries(v);
    entries.sort((a, b) => ((a[0].length * 31 + seed) % 7) - ((b[0].length * 17 + seed) % 7) || (a[0] < b[0] ? 1 : -1));
    return Object.fromEntries(entries.map(([k, x]) => [k, shuffleKeys(x, seed + 1)]));
  }
  return v;
}

describe("PROPERTY 2: canonical encoding is stable", () => {
  it("canonical(parse(canonical(x))) === canonical(x)", () => {
    fc.assert(
      fc.property(valueArb, (v) => {
        const c = canonicalize(v);
        expect(canonicalize(parseCanonical(c))).toBe(c);
      }),
      runs(),
    );
  });

  it("key order and whitespace never change the bytes", () => {
    fc.assert(
      fc.property(valueArb, fc.integer({ min: 0, max: 1000 }), (v, seed) => {
        const c = canonicalize(v);
        const pretty = JSON.stringify(shuffleKeys(v, seed), null, 2);
        expect(canonicalize(JSON.parse(pretty))).toBe(c);
      }),
      runs(),
    );
  });

  it("parseCanonical rejects any text that is not exactly canonical", () => {
    fc.assert(
      fc.property(valueArb, (v) => {
        const c = canonicalize(v);
        const pretty = JSON.stringify(v, null, 1);
        if (pretty === c) return;
        expect(() => parseCanonical(pretty)).toThrow();
      }),
      runs(),
    );
  });
});

describe("canonical encoding: examples", () => {
  it("sorts keys, escapes only quote and backslash, keeps non-ASCII as is", () => {
    expect(canonicalize({ b: 1, a: [true, "Kreyòl \"lang\" \\"], c: { z: -5, y: "😀" } })).toBe(
      '{"a":[true,"Kreyòl \\"lang\\" \\\\"],"b":1,"c":{"y":"😀","z":-5}}',
    );
  });
  it("omits undefined properties and writes -0 as 0", () => {
    expect(canonicalize({ a: undefined, b: -0 })).toBe('{"b":0}');
  });
  it.each([
    ["float", { a: 1.5 }],
    ["unsafe integer", { a: 2 ** 53 }],
    ["null", { a: null }],
    ["non-NFC (o + combining grave)", { a: "Kreyo\u0300l" }],
    ["control character", { a: "line\nbreak" }],
    ["C1 control", { a: "x\u0085" }],
    ["lone surrogate", { a: "\ud800" }],
    ["key with dash", { "a-b": 1 }],
    ["key starting with underscore", { _a: 1 }],
    ["Date object", { a: new Date(0) }],
  ])("rejects %s", (_name, v) => {
    expect(() => canonicalize(v)).toThrow();
  });
  it.each([
    ['{"a":1.0}'],
    ['{"a":1e2}'],
    ['{"b":1,"a":2}'],
    ['{"a":1,"a":2}'],
    ['{"a":"\\u0041"}'],
    [' {"a":1}'],
    ['{"__proto__":1}'],
  ])("parseCanonical rejects %s", (t) => {
    expect(() => parseCanonical(t)).toThrow();
  });
  it("rejects nesting deeper than 8", () => {
    let v: unknown = 1;
    for (let i = 0; i < 10; i++) v = [v];
    expect(() => canonicalize(v)).toThrow();
  });
});

describe("base64url is strict", () => {
  it("round trips any bytes", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 100 }), (b) => {
        expect(fromBase64url(toBase64url(b))).toEqual(b);
      }),
      runs(),
    );
  });
  it("each byte string has exactly one text form (non-zero trailing bits rejected)", () => {
    expect(toBase64url(new Uint8Array([255]))).toBe("_w");
    expect(() => fromBase64url("_x")).toThrow();
    expect(() => fromBase64url("_w==")).toThrow();
    expect(() => fromBase64url("a")).toThrow();
    try {
      fromBase64url("a+b/");
    } catch (e) {
      expect(isCoreError(e, "BASE64_INVALID")).toBe(true);
    }
  });
});
