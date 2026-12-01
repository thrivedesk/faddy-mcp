# Changelog

The version follows the Faddy MCP server at `https://mcp.faddy.app/mcp` (`server.json`); every file here moves with it.

## [0.2.0] - 2026-11-30

First public release of the listing files.

- Connect steps for Claude, Claude Code, ChatGPT, Cursor, VS Code, Cline, Gemini CLI, Windsurf and any MCP client.
- Manifests: MCP Registry `server.json` (`app.faddy/mcp`), Agent Plugins `plugin.json` and `mcp.json` (ChatGPT and
  Cursor), Gemini CLI extension, Cline `llms-install.md`, Glama `glama.json`, Docker MCP catalog entry.
- Logos: 512 and 400 px PNG, square SVG and a dark variant.
- Eleven tools: list_workspaces, list_forms, get_form, list_block_types, create_form, edit_form, publish_form,
  unpublish_form, duplicate_form, list_submissions, get_form_summary. No tool deletes anything.
