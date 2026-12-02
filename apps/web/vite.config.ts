import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The operator public key is built into the app (design 4): scripts/write-operator-env.mjs
// writes it to .env.production.local from the repo's .secrets/operator.pub before a build.
// In dev, /api is proxied to the Hono server (npm run dev:api, port 4095).
export default defineConfig({
  base: "/",
  plugins: [react()],
  server: { port: 5195, proxy: { "/api": "http://127.0.0.1:4095" }, fs: { allow: ["../.."] } },
  build: { outDir: "dist", emptyOutDir: true, assetsInlineLimit: 0 },
  test: { include: ["test/**/*.test.ts"], testTimeout: 60_000 },
});
