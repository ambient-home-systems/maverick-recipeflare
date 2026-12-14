// Serves the built app from a local Worker for the end-to-end run, on its own
// port and with its own empty database, so a run never touches the data that
// `pnpm dev` uses and always starts from nothing.
//
//   node scripts/e2e-server.mjs <port> [passkeys]
//
// Playwright starts and stops this (playwright.config.ts). With `passkeys` it is
// the server the sign-in specs run against (e2e/passkeys/): signing in only with
// passkeys and device tokens, no dev provider, a setup secret of its own, and its
// own database. It serves the build the first server made, so it is started second.

import { spawn, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const port = process.argv[2] ?? "8799";
const passkeys = process.argv[3] === "passkeys";
const state = join(root, ".wrangler", passkeys ? "e2e-passkeys" : "e2e");

/** The passkey server's setup secret. Invented for the run; e2e/passkeys/helpers.ts has it too. */
const E2E_SETUP_SECRET = "e2e-setup-secret-not-a-real-one";

function run(label, command, args) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, CI: process.env.CI ?? "true" },
  });
  if (result.status !== 0) {
    console.error(`e2e: "${label}" failed`);
    process.exit(result.status ?? 1);
  }
}

rmSync(state, { recursive: true, force: true });
if (!passkeys) {
  run("build the web app", "pnpm", ["run", "build"]);
}
run("apply migrations", "pnpm", [
  "exec",
  "wrangler",
  "d1",
  "migrations",
  "apply",
  "DB",
  "--local",
  "--persist-to",
  state,
]);

// Signed in as an invented member, which the dev provider allows on localhost only;
// or, for the sign-in specs, with passkeys alone. `--var` wins over a developer's
// `.dev.vars`, so AUTH_MODE is stated either way.
const signIn = passkeys
  ? [
      "--var",
      "AUTH_MODE:off",
      "--var",
      "AUTH_PROVIDERS:session,device",
      "--var",
      `SETUP_SECRET:${E2E_SETUP_SECRET}`,
    ]
  : ["--var", "AUTH_MODE:dev", "--var", "DEV_MEMBER_EMAIL:cook@example.com"];
const server = spawn(
  "pnpm",
  [
    "exec",
    "wrangler",
    "dev",
    // No Cloudflare account is needed or used: the AI binding, the one
    // binding that only exists remotely, is left out.
    "--local",
    "--port",
    port,
    "--persist-to",
    state,
    ...signIn,
    // A scripted stand-in for the AI model, so that an import that needs one
    // can be driven from end to end without a Cloudflare account.
    "--var",
    "AI_MODE:stand-in",
    // A scripted stand-in for the video fetcher, so that a video import can be driven too.
    "--var",
    "FETCHER_MODE:stand-in",
    // The owner may run saved imports again under another profile, so the report's buttons can be driven.
    "--var",
    "AI_COMPARE:on",
    "--show-interactive-dev-session=false",
  ],
  { cwd: root, stdio: "inherit", shell: process.platform === "win32" },
);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.kill(signal));
}
server.on("exit", (code) => process.exit(code ?? 0));
