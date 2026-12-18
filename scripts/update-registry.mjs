#!/usr/bin/env node
// Adds a signed release to registry/index.json.
//   node scripts/update-registry.mjs <file.tmxplug> <tag>
// Reads <file>.sig next to it. Run by the release workflow after it signed.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
);
const [file, tag] = process.argv.slice(2);
if (!file || !/^v\d+\.\d+\.\d+$/.test(tag ?? "")) {
  throw new Error("usage: update-registry.mjs <file.tmxplug> <vX.Y.Z>");
}
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, "manifest.json"), "utf8"),
);
const version = tag.slice(1);
if (manifest.version !== version) {
  throw new Error(
    `Tag ${tag} does not match manifest version ${manifest.version}`,
  );
}
const bytes = fs.readFileSync(file);
const signature = fs.readFileSync(`${file}.sig`, "utf8").trim();
const repo = manifest.repository.replace(/\/$/, "");

/** The CHANGELOG section of this version, without its heading. */
function notes() {
  const text = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8");
  const start = text.indexOf(`## ${version}\n`);
  if (start === -1) return undefined;
  const body = text.slice(start + `## ${version}\n`.length);
  const end = body.search(/^## /m);
  return (end === -1 ? body : body.slice(0, end)).trim() || undefined;
}

const entry = {
  version,
  api: String(manifest.engine.api)
    .replace(/^[^\d]*/, "")
    .split(".")[0],
  url: `${repo}/releases/download/${tag}/${path.basename(file)}`,
  sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
  signature,
  size: bytes.length,
  capabilities: manifest.capabilities,
  engine: manifest.engine,
  releaseNotesUrl: `${repo}/releases/tag/${tag}`,
  notes: notes(),
  publishedAt: new Date().toISOString(),
};

const indexFile = path.join(root, "registry", "index.json");
const index = JSON.parse(fs.readFileSync(indexFile, "utf8"));
let plugin = index.plugins.find((candidate) => candidate.id === manifest.id);
if (!plugin) {
  plugin = { id: manifest.id, versions: [], gated: [] };
  index.plugins.push(plugin);
}
Object.assign(plugin, {
  name: manifest.name,
  description: manifest.description,
  author: manifest.author.name,
  category: manifest.category,
  repository: manifest.repository,
  icon: manifest.icon,
  docs: manifest.docs,
  features: manifest.features,
  contributes: Object.keys(manifest.contributes ?? {}),
});
plugin.versions ??= [];
// Needs Termix newer than 26.10.2, so it goes in gated, newest first.
plugin.gated = [
  entry,
  ...(plugin.gated ?? []).filter((v) => v.version !== version),
];
index.updatedAt = new Date().toISOString();
fs.writeFileSync(indexFile, `${JSON.stringify(index, null, 2)}\n`);
console.log(`registry: ${manifest.id} ${version} sha256 ${entry.sha256}`);
