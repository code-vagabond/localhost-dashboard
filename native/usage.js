// Claude plan usage (session / weekly limits), as reported by the Claude CLI's own
// `/usage` command. Used by the native host for { "type": "usage" } requests.
// The command is answered locally by the CLI: no model call, no tokens.
"use strict";
const { execFile } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

// The browser starts the host with a minimal PATH, so look in the usual places.
const BINS = [
  path.join(os.homedir(), ".local/bin/claude"),
  "/opt/homebrew/bin/claude",
  "/usr/local/bin/claude",
];

// "Current week (all models): 25% used · day 6 of 7 · resets Dec 25 at 3pm (Europe/Berlin)"
function parse(text) {
  const limits = [];
  for (const line of String(text).split("\n")) {
    const m = line.match(/^Current (.+?):\s*(\d+(?:\.\d+)?)% used(.*)$/);
    if (!m) continue;
    const resets = m[3].match(/resets (.+?)(?:\s*\([^()]*\))?\s*$/)?.[1] || "";
    limits.push({ name: m[1], used: Number(m[2]), resets });
  }
  return limits;
}

function claudeUsage() {
  const bin = BINS.find((b) => fs.existsSync(b));
  if (!bin) return Promise.resolve({ ok: false, error: "claude CLI not found" });
  // --safe-mode skips hooks and plugins; no session file, so this never shows up in "Agent sessions".
  const args = ["-p", "/usage", "--safe-mode", "--output-format", "json", "--no-session-persistence"];
  return new Promise((resolve) => {
    const child = execFile(bin, args, { cwd: os.tmpdir(), encoding: "utf8", timeout: 30000 }, (err, stdout) => {
      let out = null;
      try { out = JSON.parse(stdout); } catch {}
      const limits = parse(out?.result);
      if (limits.length) return resolve({ ok: true, at: Date.now(), limits });
      resolve({ ok: false, error: String(out?.result || err?.message || "no usage data").slice(0, 300) });
    });
    child.stdin.end();
  });
}

module.exports = { claudeUsage, parse };

// `node usage.js` prints the result, to check what the dashboard will show.
if (require.main === module) claudeUsage().then((r) => console.log(JSON.stringify(r, null, 2)));
