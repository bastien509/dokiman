// Starts the Dokiman web server: the API plus the built SPA (apps/web/dist). One Node process,
// one log writer (run a single PM2 instance).
//   PORT=4095 DOKIMAN_SECRETS=/path/.secrets DOKIMAN_DATA=/path/var npx tsx apps/web/server/index.ts
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { demoRecords, PROTECTED_DEMO_SLUGS } from "../src/lib/demo";
import { createApp } from "./app";
import { defaultDirs, loadOrCreateOperator, seedDemo } from "./seed";
import { fileStore } from "./store";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const dist = resolve(here, "../dist");
const dirs = defaultDirs(repo);

const operator = loadOrCreateOperator(dirs.secrets);
const store = fileStore(dirs.data);
const { seeded } = seedDemo(store, operator);

const demos = demoRecords();
const app = createApp({
  store,
  operator,
  protectedRecordIds: new Set(demos.filter((d) => PROTECTED_DEMO_SLUGS.includes(d.slug)).map((d) => d.signed.card.id)),
  demoRecords: demos.map((d) => ({ slug: d.slug, url: d.url, body: d.signed.body ?? null })),
});

// Static files: hashed assets are immutable; index.html, sw.js and the manifest are not cached.
const indexHtml = existsSync(resolve(dist, "index.html")) ? readFileSync(resolve(dist, "index.html"), "utf8") : "<p>Run npm run build first.</p>";
app.use("/assets/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "public, max-age=31536000, immutable");
});
app.use("/*", serveStatic({ root: dist.replace(/\\/g, "/") }));
app.get("*", (c) => {
  c.header("Cache-Control", "no-cache");
  return c.html(indexHtml);
});

const port = Number(process.env.PORT ?? 4095);
serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? "127.0.0.1" }, (info) => {
  console.log(`[dokiman] http://${info.address}:${info.port} seeded=${seeded} operator=${operator.label}`);
});
