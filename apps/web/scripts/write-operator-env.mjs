// Before `vite build`: put the operator public key into .env.production.local so the app
// verifies the registry against a key built into it (design 4), not one it downloads.
// The key comes from the repo's ignored .secrets/operator.pub (written by the server on start).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pubPath = process.env.DOKIMAN_OPERATOR_PUB_FILE ?? resolve(here, "../../../.secrets/operator.pub");
if (!existsSync(pubPath)) {
  console.error(`[build] ${pubPath} not found. Start the server once (npm start) to create the operator key.`);
  process.exit(1);
}
const pub = readFileSync(pubPath, "utf8").trim();
if (!/^[A-Za-z0-9_-]{43}$/.test(pub)) {
  console.error("[build] operator.pub is not a base64url Ed25519 public key");
  process.exit(1);
}
writeFileSync(resolve(here, "../.env.production.local"), `VITE_OPERATOR_PUB=${pub}\n`);
console.log(`[build] operator key ${pub.slice(0, 8)}… built into the app`);
