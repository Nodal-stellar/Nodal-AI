---
description: "Create your first Nodal AI agent and run the MCP server."
---

# Quick Start

Create an agent and run a read-only task. Set up `.env` first, as described in [Agent Configuration](./agent-config.md).

## Create Your First Agent

```typescript
import { PayFiAgent } from './backend/agent';

// Configuration is read from the environment (.env); built-in tools are registered for you
const agent = new PayFiAgent();

const result = await agent.run({ type: 'account_info', payload: {} });
console.log(result.success ? result.data : result.error);

agent.destroy();
```

## Run the MCP Server

```bash
npm run mcp
```

For MCP clients, use the compiled entrypoint (`npm run build` first) or the
Docker Compose `mcp` profile — see [MCP Server](./mcp.md).

## Generate Tool Schemas

```bash
npm run tools:schema
```

This generates `docs/tools.schema.json` with machine-readable tool definitions.

## Next Steps

- [Architecture](./architecture.md) - Understand the system design
- [Agent Configuration](./agent-config.md) - Configure your agent
- [Tools System](./tools.md) - Learn about the tools framework
