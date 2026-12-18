# AGENTS.md

This repo is a [Termix](https://github.com/Termix-SSH/Termix) plugin. These notes are for AI coding tools.

## Read first

Before changing anything, read `node_modules/@termix-ssh/plugin-sdk/PLUGIN-GUIDE.md`. It covers the
manifest, backend, database, frontend, UI, testing, releasing and submitting to the community registry,
and it matches the SDK version installed here. If it is missing, run `npm install`. If it is still missing,
the SDK is older than 1.0.6: run `npm install -D @termix-ssh/plugin-sdk@latest` or read
https://docs.termix.site/develop instead.

If the guide and the SDK's TypeScript types disagree, the types are right.

## About this plugin

Desktop Agent: screenshots and mouse/keyboard input for a host's remote desktop,
as Termix actions and through its own MCP endpoint. Read `FORK.md` first: it
explains the vendored upstream engine, what must never be edited by hand and
how releases and the registry work.

With the admin setting `allActions` the MCP endpoint also offers every Termix
action allowed for MCP (`src/backend/termix-tools.ts`, adapted from the
Operations Center). FORK.md lists the core behaviour it relies on.

## Commands

```bash
npm run build        # bundle into dist/
npm test             # run the tests
npm run typecheck    # type check
npm run validate     # check manifest.json, migrations, changelog and docs
npm run migrations   # write migrations after changing src/backend/tables.ts
npm run pack         # write <id>-<version>.tmxplug
npm run format       # format with Prettier
```

`npx termix-plugin dev --server <url> --key <tmx_...>` installs the plugin on a Termix server with
developer mode on and reinstalls it on every save. Don't start it unless the user asks.

## The plugin process

The backend runs in its own Node process (plugin API 2). It reaches Termix only through `ctx`, can read only
its own folder and opens no sockets or child processes unless a capability grants it. List every
`ctx.schedule.every` id, `ctx.events.on` topic and `ctx.registry.provide` key in the manifest's `sandbox`
block, await `services.get` and `registry.consume`, and pass only plain data to `ctx`. The tests run with
`createMockCtx({ sandbox: true })`, which applies the same rules. The guide's "The plugin process" section
has the details.

The frontend runs in a sandboxed frame that reaches only its own routes. `tests/frontend/frame.test.ts`
(`checkFrameApp`) and `frame-views.test.ts` (`checkFrameViews`) fail when the plugin registers or reads
something a frame can't. Keep both; the guide's "Frames" section has the rules.

## Actions

Declare what the plugin can do in `contributes.operations` and register each handler with `ctx.operations.register` (see `src/backend/operations.ts`). Every surface then finds it on its own: Operations Center, Automations, the CLI, the phone app and the command palette. Read the Operations section of PLUGIN-GUIDE.md before adding one.

## Layouts and themes

A plugin can also be a layout (`contributes.layouts`, capability `ui:layout`, `app.registerLayout` in the
frontend, shell state from `useShell()`) or add themes (`contributes.themes`, capability `ui:theme`, one CSS
file per theme scoped under `.<id>`). A theme only plugin has no `src/`: just `manifest.json`, `themes/*.css`,
`locales/` and a test that runs `validateThemeCss()`. The guide's "Layouts and themes" section has the rules.

## Done means

- `npm test`, `npm run typecheck`, `npm run validate`, `npm run build` and `npm run format:check` pass
- `npx termix-plugin migrations --check` passes
- New UI text is in `locales/en.json`, new routes have an `@openapi` block and a test
- New routes and sockets have an entry in `authz.json` (the guide's "Authorization table" section)
- `docs/` and the section below still match what the plugin does
- User facing changes are in `CHANGELOG.md` under the version they ship in

## Plugin notes

Keep this section current when the plugin changes: decisions that aren't obvious from the code, and anything
that has bitten you before.

- Layout: `src/backend/worker.ts` runs one headless engine session per worker (vendored
  `src/backend/vendor/engine`, never edit by hand, see `FORK.md`). `sessions.ts` owns workers, logins and
  the screenshot cache. `operations.ts` registers the Termix actions. `mcp.ts` is the MCP endpoint; it calls
  the actions through `ctx.operations.invoke` so rules, approvals and history apply.
- No native modules. The plugin process blocks `process.dlopen` (0.1.0 failed to start because of
  `sharp`). Image work happens in the worker: `scale.ts` plus the engine WASM encoders.
- A new session draws a black screen for a moment. `screenshot` waits `FIRST_FRAME_MS` after ready.
- The MCP tool descriptions and server instructions are what other agents read. Put usage rules and known
  limits there, not only in docs.
- Known limit: End, Ctrl+End, PageUp and PageDown did not arrive on a Windows 10 RDP host although the
  engine emits the right scancodes (0x14F, 0x149, 0x151). Unclear whether upstream has the same issue.
- Releases come from `.github/workflows/release.yml` only (signing key is a repo secret). Termix caches a
  registry index for 15 minutes; an admin can force a refresh with `GET /plugins/registry?refresh=1`.
- Test a release on a real host: screenshot, a harmless input in an editor, screenshot to check,
  disconnect. Never click security prompts on someone's desktop.
