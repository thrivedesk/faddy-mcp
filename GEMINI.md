# Faddy

The `faddy` MCP server builds and manages forms in the user's Faddy workspace.

- New forms are created as drafts. Call `publish_form` only when the user asks to publish or go live.
- Before building a new form, ask about its purpose, audience, tone and branding unless the user already said.
- Call `get_form` before `edit_form` on an existing form, and use the ids it returns.
- Always give the user the `editor_url`, and the `public_url` once the form is published.
- You cannot delete forms or responses; say so instead of trying something else.
- One workspace per connection: to use another, the user disconnects in Faddy and connects again.
- The first call asks the user to connect; if a tool says the connection ended, run `/mcp auth faddy`.
