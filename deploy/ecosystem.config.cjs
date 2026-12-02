// PM2 file for the VPS (OPS-1). One instance only: the server is the single writer of the
// append-only logs. No secret is written here; the operator key is read from .secrets/.
//   pm2 start deploy/ecosystem.config.cjs && pm2 save
const path = require("path");
const root = path.resolve(__dirname, "..");
module.exports = {
  apps: [
    {
      name: "dokiman",
      cwd: root,
      script: "node_modules/tsx/dist/cli.mjs",
      args: "apps/web/server/index.ts",
      interpreter: process.env.DOKIMAN_NODE || "/root/.nvm/versions/node/v22.14.0/bin/node",
      instances: 1,
      exec_mode: "fork",
      env: {
        NODE_ENV: "production",
        PORT: "4095",
        HOST: "127.0.0.1",
        DOKIMAN_SECRETS: path.join(root, ".secrets"),
        DOKIMAN_DATA: path.join(root, "var"),
      },
      max_memory_restart: "300M",
    },
  ],
};
