# Changelog

## 0.2.0

### Added

- Admin setting "Offer every Termix action over MCP": the MCP endpoint also offers every action other plugins allow for MCP, with `list_hosts`, like the Operations Center endpoint, so one MCP server is enough
- Destructive actions offered this way take `confirmed`, which is passed to the Termix gate

## 0.1.3

### Changed

- MCP instructions and tool descriptions explain the workflow, coordinates, screen locking, security prompts, hidden dialogs and the known key limits

## 0.1.2

### Fixed

- The first screenshot after connecting waits until the desktop has drawn instead of returning a black picture

## 0.1.1

### Fixed

- Screenshots are scaled inside the engine worker. The plugin process cannot load sharp, so 0.1.0 did not start

## 0.1.0

### Added

- Screenshot, click, type, key, scroll, status and disconnect actions for RDP and VNC hosts
- An MCP endpoint at `/plugin-api/desktop-agent/mcp` that returns screenshots as images
- Logins come from a credential saved in Termix
- Idle sessions close after a set time so the desktop is not held
- Built on the engine of the official Remote Desktop plugin 1.4.5
