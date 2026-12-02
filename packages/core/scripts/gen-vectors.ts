import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildVectors } from "./vectors.js";

const out = fileURLToPath(new URL("../test-vectors/dokiman-v1.json", import.meta.url));
writeFileSync(out, `${JSON.stringify(buildVectors(), null, 2)}\n`, "utf8");
console.log(`wrote ${out}`);
