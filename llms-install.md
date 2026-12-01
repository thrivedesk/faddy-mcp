# Installing the Faddy MCP server (for Cline and other AI agents)

Faddy's MCP server is hosted: there is nothing to clone, build or run, and no API key to ask the user for.

1. Add this entry to `cline_mcp_settings.json` (keep any servers already there):

   ```json
   {
     "mcpServers": {
       "faddy": {
         "type": "streamableHttp",
         "url": "https://mcp.faddy.app/mcp",
         "disabled": false,
         "autoApprove": []
       }
     }
   }
   ```

   `type` must be `streamableHttp`; without it Cline uses the older SSE transport, which this server does not offer.

2. Sign in. The server uses OAuth: the first request answers `401`, and Cline opens Faddy in the browser (or offers
   **Authorize** for faddy in its MCP servers view). Tell the user to sign in to Faddy (or create a free account),
   pick the workspace Cline may use, and choose **Allow**. Never ask the user to paste a password or token into the
   chat.

3. Check it works: call the `list_workspaces` tool. It returns the one workspace the user picked, with their role.
   Then `list_forms` lists that workspace's forms.

Good to know:

- New forms are always drafts. Call `publish_form` only when the user asks to publish or go live.
- The server cannot delete forms or responses.
- One workspace per connection. To switch, the user disconnects in Faddy (Profile settings › API & AI › Connected
  apps) and connects again.
- If the client can't do OAuth for remote servers, the fallback is a personal API key sent as
  `Authorization: Bearer fdy_…`; the user creates it in Faddy (Profile settings › API & AI). Steps:
  https://console.faddy.app/agent-setup.md

Help: https://faddy.app/help/
