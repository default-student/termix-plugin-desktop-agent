#!/usr/bin/env node
// Copies the built-in remote desktop engine from the official Remote Desktop
// plugin (Apache-2.0) at the tag in .github/upstream-release-tag into
// src/backend/vendor/engine, and records tag and commit in UPSTREAM.json.
//
//   node scripts/sync-upstream.mjs            use the recorded tag
//   node scripts/sync-upstream.mjs v1.4.6     move to another tag
//   node scripts/sync-upstream.mjs --latest   move to the newest release tag
//
// Never edit files under src/backend/vendor by hand: they are overwritten here.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const REPO = "https://github.com/Termix-SSH/Plugin-Remote-Desktop.git";
const root = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
);
const tagFile = path.join(root, ".github", "upstream-release-tag");
const vendor = path.join(root, "src", "backend", "vendor");
const git = (args, cwd) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();

function latestTag() {
  const tags = git(["ls-remote", "--tags", "--refs", REPO])
    .split("\n")
    .map((line) => line.split("refs/tags/")[1])
    .filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag ?? ""));
  const key = (tag) => tag.slice(1).split(".").map(Number);
  tags.sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  return tags.at(-1);
}

const arg = process.argv[2];
const tag =
  arg === "--latest"
    ? latestTag()
    : (arg ?? fs.readFileSync(tagFile, "utf8").trim());
if (!/^v\d+\.\d+\.\d+$/.test(tag ?? ""))
  throw new Error(`Not a stable tag: ${tag}`);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "desktop-agent-upstream-"));
try {
  git([
    "-c",
    "advice.detachedHead=false",
    "clone",
    "--quiet",
    "--depth",
    "1",
    "--branch",
    tag,
    REPO,
    tmp,
  ]);
  const commit = git(["rev-parse", "HEAD"], tmp);
  const source = path.join(tmp, "src", "backend", "engine");
  const target = path.join(vendor, "engine");
  fs.rmSync(vendor, { recursive: true, force: true });
  fs.mkdirSync(vendor, { recursive: true });
  fs.cpSync(source, target, { recursive: true });
  // Main thread parts of the official plugin are not used here.
  // Main thread parts, the official worker entry and the protocols this
  // plugin does not offer (their npm dependencies are not installed here).
  for (const file of [
    "index.ts",
    "session.ts",
    "defaults.ts",
    "worker.ts",
    "worker/clients.ts",
    "worker/telnet",
    "worker/rustdesk",
  ]) {
    fs.rmSync(path.join(target, file), { recursive: true, force: true });
  }
  for (const file of ["LICENSE", "NOTICE"]) {
    fs.copyFileSync(
      path.join(tmp, file),
      path.join(vendor, `${file}.upstream`),
    );
  }
  fs.writeFileSync(
    path.join(vendor, "UPSTREAM.json"),
    `${JSON.stringify({ repository: REPO, tag, commit, path: "src/backend/engine" }, null, 2)}\n`,
  );
  fs.writeFileSync(tagFile, `${tag}\n`);
  console.log(`Vendored ${tag} (${commit})`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
