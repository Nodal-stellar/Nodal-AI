---
description: "Give Cursor, Claude Code and other coding assistants current Nodal AI documentation."
---

# Use with AI assistants

Coding assistants often guess at APIs they were not trained on. Give yours the
current Nodal AI documentation in one of these ways.

## Context7

[Context7](https://context7.com) is an MCP server that fetches library
documentation on demand. Add it to your assistant. For Claude Code:

```bash
claude mcp add context7 -- npx -y @upstash/context7-mcp
```

For Cursor, add it to `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "context7": {
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp"]
    }
  }
}
```

Then name the library in your prompt:

```text
Build an agent that pays for an x402 API with a 5 USDC daily limit.
use library /nodal-stellar/nodal-ai
```

The repository's `context7.json` selects the folders Context7 indexes and the
rules it passes to assistants.

## llms.txt

For tools that read a URL instead:

- [llms.txt](https://nodal-stellar.github.io/Nodal-AI/llms.txt) is an index of every page.
- [llms-full.txt](https://nodal-stellar.github.io/Nodal-AI/llms-full.txt) is the full documentation in one file.

## Check what you get

Review generated code before you run it, and run it on testnet first. Check that:

- amounts are strings, and non-native assets have an issuer
- secret keys come from the environment
- the code handles `success: false` and the `PENDING_APPROVAL` error type

To let an assistant use Nodal's tools, rather than write code with them, see
[MCP Server](./mcp.md).
