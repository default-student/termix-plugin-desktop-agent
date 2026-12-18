# Desktop Agent: maintenance runbook

Own Termix plugin, not a fork of a whole repository. It vendors the built-in
remote desktop engine of the official [Remote Desktop plugin](https://github.com/Termix-SSH/Plugin-Remote-Desktop)
(Apache-2.0) and adds headless sessions, agent actions and an MCP endpoint with
image results.

## Why not a fork of the official plugin

- Termix lets only the official registry offer the ids `remote-desktop` and
  `operations-center`. A fork needs its own id, and the host RDP settings and
  logins are stored per plugin id.
- So this plugin has its own id `desktop-agent`, its own host settings and
  points at a saved Termix credential instead of copying a password.

## Upstream

| Item                            | Where                                                                       |
| ------------------------------- | --------------------------------------------------------------------------- |
| Pinned upstream tag             | `.github/upstream-release-tag`                                              |
| Vendored files, tag and commit  | `src/backend/vendor/` and `src/backend/vendor/UPSTREAM.json`                |
| Sync                            | `npm run sync-upstream` (recorded tag), `npm run sync-upstream -- --latest` |
| What breaks on upstream changes | `tests/backend/engine-contract.test.ts`, `src/backend/worker.ts`            |

Never edit `src/backend/vendor/` by hand. Only stable tags `vX.Y.Z`. If the
contract tests or the typecheck fail after a sync, port deliberately; do not
publish.

Parts of upstream this plugin relies on:

- `EngineCore` from `worker/core.ts` with its `handle` messages
  (`start`, `join`, `input`, `stop`).
- The private `Display.source` (`PixelSource` with `png` and `jpeg`). Checked by
  the contract test.
- RDP and VNC clients and the guacd parameter names they read.

## Termix

- `engine.termix` and `engine.api` in `manifest.json`. `resolveLogin` needs
  Termix 26.11.3.
- No native modules: the plugin process blocks `process.dlopen`, so `sharp` cannot load. Screenshots are scaled in the worker (`src/backend/scale.ts`) and encoded by the engine WASM.
- MCP route `/plugin-api/<id>/mcp` is allowed for API keys with the
  `operations:run` scope (core `key-scopes.ts`).

- Termix caches a registry index for 15 minutes. After a release, an admin can
  refresh it with `GET /plugins/registry?refresh=1` and then update the plugin
  (`POST /plugins/desktop-agent/update` with `version` and `capabilities`), or
  wait for auto-update. A version that asks for new capabilities waits for an
  admin.

## Every Termix action over MCP (setting `allActions`)

`src/backend/termix-tools.ts` follows the MCP bridge of the Operations Center
(`src/backend/mcp.ts`, tag in `.github/operations-center-tag`). Same tool
names, schemas and `list_hosts`. Local difference: destructive actions offer
`confirmed` and pass it to `ctx.operations.invoke`. Operations Center does not,
so `fleets.exec` and other destructive actions fail there with "needs
confirmation".

Why here and not a patch of the bundled Operations Center: the bundle sits in
the Termix image. A patched copy has to be bind mounted and ported on every
Termix update, otherwise old code silently replaces the new version. This
plugin is released, tested and updated on its own.

Termix core behaviour it relies on (checked against 26.12.1):

- `ctx.operations.list({ surface: "mcp" })` leaves out actions of plugins not
  signed as official (`operations/catalog.ts`). That is why this plugin's own
  actions come in as the `desktop_*` tools instead.
- `ctx.operations.invoke` checks only `operations:invoke` and `invokes`
  (`"*"` here), keeps the API key's scopes and host grant, and passes
  `confirmed` (`plugins/ctx-operations.ts`). The gate refuses destructive
  actions without it (`operations/gate.ts`).
- Operations Center rules match the origin by `via` (`"mcp"`), not by the
  calling plugin, so rules for MCP apply unchanged.
- Sensitive outputs are removed for the caller too, so screenshot bytes can
  never travel in action data. They stay in this plugin's memory.

The weekly upstream sync also compares the newest Operations Center release
with the recorded tag and opens an issue when it moved. Check its `mcp.ts`
diff, port what fits, then record the new tag. If upstream starts passing
`confirmed`, nothing is lost: this endpoint keeps working the same way.

## Release and registry

- Signing key: GitHub secret `TERMIX_PLUGIN_SIGNING_KEY` (never in the repo).
  Public key and key id: see README.
- Release: bump the version in `manifest.json`, `package.json` and
  `CHANGELOG.md` on main, then run `.github/workflows/release.yml` by hand. It
  tests, builds, signs, verifies against the registry key, publishes the GitHub
  release and commits the updated `registry/index.json`. The official reusable
  workflow is not used, so the signing key never reaches code pinned to a
  moving branch.
- Registry index: `registry/index.json` in this repo, served through GitHub raw.
  Versions sit in `gated` because they need Termix newer than 26.10.2. Termix
  pins the key fingerprint when the registry is added.
- Upstream sync: `.github/workflows/upstream-sync.yml` checks weekly, vendors the
  newest stable tag, runs every check and opens a pull request. Merge, bump the
  version, release, then test on a real host.

## Checks before a release

```bash
npm ci
npm run typecheck
npm test
npm run validate
npm run build
```

A green build does not prove a desktop session works. After a release, check
on the real server: install or update from the registry, take one screenshot
of the test host, then disconnect.
