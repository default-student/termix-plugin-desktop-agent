# Termix Desktop Agent

A [Termix](https://github.com/Termix-SSH/Termix) plugin that lets AI tools see
and use a host's remote desktop: screenshots, mouse and keyboard over RDP or
VNC, with a login saved in Termix and every step under Termix approval rules.
Screenshots reach MCP clients as real images. Optionally the same MCP endpoint
offers every other Termix action too, so one MCP server is enough.

Not an official Termix plugin. It vendors the built-in engine of the official
[Remote Desktop plugin](https://github.com/Termix-SSH/Plugin-Remote-Desktop)
(Apache-2.0), see [NOTICE](NOTICE).

- Usage: [docs/index.md](docs/index.md)
- Maintenance and upstream sync: [FORK.md](FORK.md)

## Install from this registry

In Termix, Plugins, Registries, add

```
https://raw.githubusercontent.com/default-student/termix-plugin-desktop-agent/main/registry/index.json
```

and check that the fingerprint Termix shows matches this key id:

```
3cc8c953fa2de33c  (public key QJFHqVTnymMZSyo4loIl7d9W/AIBrqGI2dj/HsqS6qg=)
```
