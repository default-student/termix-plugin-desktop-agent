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

## Release and registry

- Signing key: GitHub secret `TERMIX_PLUGIN_SIGNING_KEY` (never in the repo).
  Public key and key id: see README.
- Release: `.github/workflows/release.yml` (official reusable workflow) from a
  `dev-X.Y.Z` branch.
- Registry index: `registry/index.json` in this repo, served through GitHub raw
  or Pages. Termix pins the key fingerprint when the registry is added.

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
