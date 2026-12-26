---
description: "The Nodal AI tools system and built-in Stellar tools."
---

# Tools System

The tools system allows you to extend the agent with new capabilities.

## Built-in Tools

Every built-in task type has a reference page with its description, whether it
moves funds, its input fields, an example payload and the errors it returns:
see the [Task Type Reference](./task-types/index.md).

Those pages are generated from the tool registry (`backend/tools/builtin.ts`)
and the example payloads in `backend/ai/toolExamples.ts`. After adding or
changing a tool, regenerate them:

```bash
npm run tools:docs
```

CI runs `npm run tools:docs:check`, which fails when a tool has no description,
no example, an example its own schema rejects, or no generated page.

## Creating Custom Tools

```typescript
import { z } from 'zod';

const myTool = {
  name: 'my_tool',
  description: 'Description of what this tool does',
  inputSchema: z.object({
    param1: z.string(),
    param2: z.number().optional()
  }),
  valueMoving: false, // true if the tool can move funds
  execute: async (input) => {
    // Your implementation
    return { result: 'success' };
  }
};
```

## Registering Tools

```typescript
agent.registerTool(myTool);
await agent.run({ type: 'my_tool', payload: { param1: 'value' } });
```

## Tool Schemas

Generate JSON schemas for all tools:

```bash
npm run tools:schema
```

This outputs to `docs/tools.schema.json`.

## Next Steps

- [PayFi & x402](./payfi.md) - Learn about payment standards
