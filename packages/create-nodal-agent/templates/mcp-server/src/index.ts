/**
 * Prints the MCP client config for this project's Nodal server.
 *   npm run config   → paste into Claude Desktop / Cursor / any MCP client
 *   npm start        → run the server over stdio
 */
import { resolve } from 'node:path';

const entry = resolve('node_modules/nodal-ai/dist/cjs/mcp/index.js');
const config = {
  mcpServers: {
    nodal: {
      command: 'node',
      args: [`--env-file=${resolve('.env')}`, entry],
    },
  },
};
console.log(JSON.stringify(config, null, 2));
