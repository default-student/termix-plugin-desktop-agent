Desktop Agent lets an AI tool see and use a host's remote desktop through Termix. It takes screenshots and sends mouse and keyboard input over RDP or VNC, with a login saved in Termix. Every step is a Termix action, so rules, approvals and run history apply.

## Turn it on

1. Add the registry that lists Desktop Agent in Plugins, Registries, check its key fingerprint, and install Desktop Agent.
2. Allow its actions for AI tools in Operations Center, since it is not an official plugin.
3. Save the desktop's username and password as a credential in Termix and note its id.
4. Open the host, turn on Desktop Agent and enter the credential id. For Windows set the domain, and the keyboard layout if it is not German.

## Use it from an AI tool

Make an API key limited to operations and, if you like, to the desktop hosts. Add an MCP server with the URL `https://<your termix>/plugin-api/desktop-agent/mcp` and the key as a bearer token.

### One MCP server for everything

An admin can turn on "Offer every Termix action over MCP" in the plugin settings. The same endpoint then also offers `list_hosts` and every action other plugins allow for MCP, with the same tool names as the Operations Center endpoint, such as `fleets__exec`. So an AI tool needs only this one server. Every call runs as the key's owner, within the key's host limits, under the approval rules for MCP.

Destructive actions take `confirmed`. Set it only after the user has agreed to that exact action; rules may still ask a person. The Operations Center endpoint has no such field, so destructive actions cannot run there.

The tools are `desktop_list_hosts`, `desktop_screenshot`, `desktop_click`, `desktop_type`, `desktop_key`, `desktop_scroll`, `desktop_status` and `desktop_disconnect`. Click and scroll coordinates are pixels of the newest screenshot.

## Good to know

- An RDP session to Windows takes over the signed in user's session and locks the local screen. Disconnect when done. Idle sessions close after the time set in the plugin settings.
- One user at a time per host.
- Work in small steps: screenshot, act, screenshot again. Coordinates are pixels of the newest screenshot. Set `maxWidth` to the screen width for exact coordinates.
- Keyboard shortcuts are more reliable than small click targets. Text is typed with the layout set on the host, so umlauts and symbols work.
- Known limit: End, Ctrl+End, PageUp and PageDown may not arrive. Use the wheel or Ctrl+Home with the arrow keys.
- Windows that stay on top can hide dialogs of other programs. Check which window is active before pressing keys.
- Screenshots stay in memory for five minutes and never reach the run history.
