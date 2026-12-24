import type {
  IAuthenticateGeneric,
  ICredentialTestRequest,
  ICredentialType,
  INodeProperties,
} from 'n8n-workflow';

/**
 * Connection to a running Nodal agent.
 *
 * - API URL / API token: the agent's HTTP server (HEALTH_PORT) and its
 *   ADMIN_API_TOKEN (or a named APPROVER_TOKENS token for approvals only).
 * - MCP URL / MCP token: the MCP HTTP transport (MCP_TRANSPORT=http) used to
 *   run tasks such as payments and balance checks.
 * - Webhook secret: WEBHOOK_SECRET, used by the Nodal Trigger node to verify
 *   X-Nodal-Signature on incoming webhooks.
 */
export class NodalApi implements ICredentialType {
  name = 'nodalApi';
  displayName = 'Nodal API';
  documentationUrl = 'https://nodal-stellar.github.io/Nodal-AI/guide/api-reference';

  properties: INodeProperties[] = [
    {
      displayName: 'API URL',
      name: 'apiUrl',
      type: 'string',
      default: 'http://localhost:3000',
      placeholder: 'https://agent.example.com',
      description: 'Base URL of the Nodal agent HTTP server (serves /health, /approvals, /spending)',
      required: true,
    },
    {
      displayName: 'API Token',
      name: 'apiToken',
      type: 'string',
      typeOptions: { password: true },
      default: '',
      description: 'ADMIN_API_TOKEN of the agent, or a named approver token',
    },
    {
      displayName: 'MCP URL',
      name: 'mcpUrl',
      type: 'string',
      default: 'http://localhost:3001/mcp',
      description: 'MCP HTTP endpoint used to run tasks (payments, balance checks). Leave empty to disable task operations.',
    },
    {
      displayName: 'MCP Token',
      name: 'mcpToken',
      type: 'string',
      typeOptions: { password: true },
      default: '',
      description: 'MCP_API_TOKEN of the agent (required when MCP_ALLOW_PAYMENTS=true)',
    },
    {
      displayName: 'Webhook Secret',
      name: 'webhookSecret',
      type: 'string',
      typeOptions: { password: true },
      default: '',
      description: 'WEBHOOK_SECRET of the agent — used by Nodal Trigger to verify signatures',
    },
  ];

  authenticate: IAuthenticateGeneric = {
    type: 'generic',
    properties: {
      headers: {
        Authorization: '=Bearer {{$credentials.apiToken}}',
      },
    },
  };

  test: ICredentialTestRequest = {
    request: {
      baseURL: '={{$credentials.apiUrl.replace(/\\/$/, "")}}',
      url: '/spending',
      method: 'GET',
    },
  };
}
