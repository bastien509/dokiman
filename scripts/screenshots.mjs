#!/usr/bin/env node
/**
 * README screenshots from a running Dokiman (default: the live site), through headless Chrome.
 *   node scripts/screenshots.mjs [baseUrl] [outDir]
 * Synthetic DEMO data only (Nadège's records, DEMO schools).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./lib/cdp.mjs";

const BASE = (process.argv[2] ?? "https://dokiman.amah.ai").replace(/\/$/, "");
const OUT = resolve(process.argv[3] ?? resolve(dirname(fileURLToPath(import.meta.url)), "../docs/img"));
mkdirSync(OUT, { recursive: true });

const b = await launch(9341);
async function shot(name, clip) {
  const { data } = await b.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { ...clip, scale: 1 } });
  writeFileSync(join(OUT, name), Buffer.from(data, "base64"));
  console.log("wrote", name);
}
const full = async (name, w, h) => shot(name, { x: 0, y: 0, width: w, height: h });
const clickText = (text) =>
  b.js(`const el = [...document.querySelectorAll('button, a')].find(e => e.textContent.trim() === ${JSON.stringify(text)}); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); await new Promise(r => setTimeout(r, 900)); return 1;`);
const docHeight = () => b.js(`return document.documentElement.scrollHeight;`);

try {
  await b.viewport(1440, 900);
  await b.open(`${BASE}/`);
  await b.js(`localStorage.clear(); sessionStorage.clear(); return 1;`);
  await b.open(`${BASE}/`);
  await sleep(800);
  await full("home.png", 1440, 900);
  await full("home-full.png", 1440, Math.min(await docHeight(), 3200));

  // Nadège's reconstructed transcript, opened from the home page (full record checked).
  await b.js(`const cards = [...document.querySelectorAll('article.card')]; cards[1].querySelector('button').click(); await new Promise(r => setTimeout(r, 1200)); window.scrollTo(0,0); return 1;`);
  await full("verify-transcript.png", 1440, Math.min(await docHeight(), 1500));

  await clickText("Tamper one byte");
  await sleep(600);
  await full("verify-tampered.png", 1440, 900);

  await b.open(`${BASE}/`);
  await b.js(`const cards = [...document.querySelectorAll('article.card')]; cards[2].querySelector('button').click(); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  await full("verify-declared.png", 1440, Math.min(await docHeight(), 1400));

  await b.open(`${BASE}/`);
  await b.js(`const cards = [...document.querySelectorAll('article.card')]; cards[3].querySelector('button').click(); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  await full("verify-revoked.png", 1440, 900);

  await b.open(`${BASE}/registry`);
  await full("registry.png", 1440, 1100);

  await b.open(`${BASE}/checklists`);
  await full("checklists.png", 1440, 1100);

  await b.open(`${BASE}/issuer`);
  await b.js(`document.querySelector('#lvl').value='RECONSTRUCTED'; document.querySelector('#lvl').dispatchEvent(new Event('change', {bubbles:true})); return 1;`);
  await sleep(300);
  await b.js(`const s = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; const el = document.querySelector('#lvl'); s.call(el,'RECONSTRUCTED'); el.dispatchEvent(new Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,300)); document.querySelector('form.card button[type=submit]').click(); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  await full("issuer.png", 1440, Math.min(await docHeight(), 1500));

  // Phone, Kreyòl, the verifier on Nadège's diploma.
  await b.viewport(390, 844, true);
  await b.open(`${BASE}/`);
  await b.js(`localStorage.setItem('dokiman.lang','ht'); return 1;`);
  await b.open(`${BASE}/`);
  await full("phone-ht-home.png", 390, 844);
  await b.js(`const cards = [...document.querySelectorAll('article.card')]; cards[0].querySelector('button').click(); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  const v = await b.rect(".verdict");
  await shot("phone-ht-verify.png", { x: 0, y: Math.max(0, v.y - 12), width: 390, height: 844 });
} finally {
  b.close();
}
