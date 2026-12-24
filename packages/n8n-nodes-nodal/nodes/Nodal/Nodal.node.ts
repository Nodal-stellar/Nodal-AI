import { randomUUID } from 'crypto';
import {
  NodeApiError,
  NodeConnectionTypes,
  NodeOperationError,
  type IDataObject,
  type IExecuteFunctions,
  type IHttpRequestOptions,
  type INodeExecutionData,
  type INodeType,
  type INodeTypeDescription,
  type JsonObject,
} from 'n8n-workflow';
import {
  baseUrl,
  dropEmpty,
  findHeldApproval,
  mcpToolCall,
  parseMcpResponse,
  type ApprovalLike,
} from '../shared';

interface NodalCredentials {
  apiUrl: string;
  apiToken?: string;
  mcpUrl?: string;
  mcpToken?: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class Nodal implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'Nodal',
    name: 'nodal',
    icon: 'file:nodal.svg',
    group: ['transform'],
    version: 1,
    subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
    description: 'Pay on Stellar, check balances and handle human approvals with a Nodal AI agent',
    defaults: { name: 'Nodal' },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: 'nodalApi', required: true }],
    properties: [
      {
        displayName: 'Resource',
        name: 'resource',
        type: 'options',
        noDataExpression: true,
        options: [
          { name: 'Task', value: 'task' },
          { name: 'Approval', value: 'approval' },
          { name: 'Agent', value: 'agent' },
        ],
        default: 'task',
      },

      // ── Task ────────────────────────────────────────────────────────────
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        displayOptions: { show: { resource: ['task'] } },
        options: [
          { name: 'Pay', value: 'pay', action: 'Send a payment', description: 'Send a Stellar payment (subject to the agent policy and approvals)' },
          { name: 'Check Balance', value: 'balance', action: 'Check an account balance' },
          { name: 'Run Task', value: 'run', action: 'Run any agent task', description: 'Run any task type with a JSON payload' },
        ],
        default: 'pay',
      },
      {
        displayName: 'Destination',
        name: 'destination',
        type: 'string',
        required: true,
        default: '',
        placeholder: 'G...',
        displayOptions: { show: { resource: ['task'], operation: ['pay'] } },
      },
      {
        displayName: 'Amount',
        name: 'amount',
        type: 'string',
        required: true,
        default: '',
        placeholder: '10.5',
        displayOptions: { show: { resource: ['task'], operation: ['pay'] } },
      },
      {
        displayName: 'Additional Fields',
        name: 'payFields',
        type: 'collection',
        placeholder: 'Add Field',
        default: {},
        displayOptions: { show: { resource: ['task'], operation: ['pay'] } },
        options: [
          { displayName: 'Asset Code', name: 'assetCode', type: 'string', default: '', description: 'Leave empty for XLM' },
          { displayName: 'Asset Issuer', name: 'assetIssuer', type: 'string', default: '' },
          { displayName: 'Memo', name: 'memo', type: 'string', default: '' },
          { displayName: 'Idempotency Key', name: 'idempotencyKey', type: 'string', default: '' },
        ],
      },
      {
        displayName: 'Wait for Approval',
        name: 'waitForApproval',
        type: 'boolean',
        default: false,
        description: 'Whether to wait until a human approves or denies the payment when the agent holds it',
        displayOptions: { show: { resource: ['task'], operation: ['pay'] } },
      },
      {
        displayName: 'Account ID',
        name: 'accountId',
        type: 'string',
        required: true,
        default: '',
        placeholder: 'G...',
        displayOptions: { show: { resource: ['task'], operation: ['balance'] } },
      },
      {
        displayName: 'Task Type',
        name: 'taskType',
        type: 'string',
        required: true,
        default: '',
        placeholder: 'x402_fetch',
        displayOptions: { show: { resource: ['task'], operation: ['run'] } },
      },
      {
        displayName: 'Payload (JSON)',
        name: 'payload',
        type: 'json',
        default: '{}',
        displayOptions: { show: { resource: ['task'], operation: ['run'] } },
      },

      // ── Approval ───────────────────────────────────────────────────────
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        displayOptions: { show: { resource: ['approval'] } },
        options: [
          { name: 'List Pending', value: 'list', action: 'List pending approvals' },
          { name: 'Approve', value: 'approve', action: 'Approve a pending payment' },
          { name: 'Deny', value: 'deny', action: 'Deny a pending payment' },
          { name: 'Wait for Decision', value: 'wait', action: 'Wait for an approval decision' },
        ],
        default: 'list',
      },
      {
        displayName: 'Approval ID',
        name: 'approvalId',
        type: 'string',
        required: true,
        default: '',
        displayOptions: { show: { resource: ['approval'], operation: ['approve', 'deny', 'wait'] } },
      },
      {
        displayName: 'Timeout (Minutes)',
        name: 'timeoutMinutes',
        type: 'number',
        default: 10,
        typeOptions: { minValue: 1 },
        displayOptions: {
          show: { resource: ['approval', 'task'], operation: ['wait', 'pay'] },
        },
      },
      {
        displayName: 'Poll Interval (Seconds)',
        name: 'pollSeconds',
        type: 'number',
        default: 5,
        typeOptions: { minValue: 1 },
        displayOptions: {
          show: { resource: ['approval', 'task'], operation: ['wait', 'pay'] },
        },
      },

      // ── Agent ──────────────────────────────────────────────────────────
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        displayOptions: { show: { resource: ['agent'] } },
        options: [
          { name: 'Get Spending', value: 'spending', action: 'Get spending status' },
          { name: 'Get Recent Results', value: 'results', action: 'Get recent task results' },
          { name: 'Pause', value: 'pause', action: 'Pause the agent kill switch' },
          { name: 'Resume', value: 'resume', action: 'Resume the agent' },
        ],
        default: 'spending',
      },
      {
        displayName: 'Limit',
        name: 'limit',
        type: 'number',
        default: 10,
        typeOptions: { minValue: 1, maxValue: 100 },
        displayOptions: { show: { resource: ['agent'], operation: ['results'] } },
      },
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const out: INodeExecutionData[] = [];
    const creds = (await this.getCredentials('nodalApi')) as unknown as NodalCredentials;
    const api = baseUrl(creds.apiUrl);

    const request = async (options: IHttpRequestOptions): Promise<IDataObject> => {
      try {
        return (await this.helpers.httpRequest({ json: true, ...options })) as IDataObject;
      } catch (err) {
        throw new NodeApiError(this.getNode(), err as JsonObject);
      }
    };
    const apiHeaders = creds.apiToken ? { Authorization: `Bearer ${creds.apiToken}` } : {};
    const callApi = (method: 'GET' | 'POST', path: string, body?: IDataObject) =>
      request({ method, url: `${api}${path}`, headers: apiHeaders, ...(body ? { body } : {}) });

    const runTask = async (itemIndex: number, taskType: string, args: Record<string, unknown>) => {
      if (!creds.mcpUrl) {
        throw new NodeOperationError(this.getNode(), 'Set "MCP URL" in the Nodal credentials to run tasks', { itemIndex });
      }
      const response = await request({
        method: 'POST',
        url: creds.mcpUrl,
        headers: creds.mcpToken ? { Authorization: `Bearer ${creds.mcpToken}` } : {},
        body: mcpToolCall(taskType, args, randomUUID()) as unknown as IDataObject,
      });
      return parseMcpResponse(response);
    };

    const listApprovals = async (): Promise<ApprovalLike[]> =>
      ((await callApi('GET', '/approvals')).approvals as unknown as ApprovalLike[]) ?? [];

    /** Poll until the approval leaves the pending list, then infer the outcome. */
    const waitForDecision = async (itemIndex: number, approvalId: string): Promise<IDataObject> => {
      const timeoutMs = (this.getNodeParameter('timeoutMinutes', itemIndex, 10) as number) * 60_000;
      const pollMs = (this.getNodeParameter('pollSeconds', itemIndex, 5) as number) * 1_000;
      const deadline = Date.now() + timeoutMs;
      let last: ApprovalLike | undefined;
      while (Date.now() < deadline) {
        const pending = await listApprovals();
        const current = pending.find((a) => a.id === approvalId);
        if (!current) {
          // Decided or expired. An approved task runs with the approval's
          // correlation id, so look for its result.
          if (last?.correlationId) {
            const results = ((await callApi('GET', '/status?limit=50')).results ?? []) as IDataObject[];
            const hit = results.find((r) => r.correlationId === last?.correlationId && r.data !== undefined && (r.data as IDataObject).status !== 'pending_approval');
            if (hit) return { approvalId, decision: 'approved', result: hit };
          }
          return { approvalId, decision: 'resolved', note: 'No longer pending — denied, expired, or approved without a recorded result' };
        }
        last = current;
        await sleep(pollMs);
      }
      return { approvalId, decision: 'timeout' };
    };

    for (let i = 0; i < items.length; i++) {
      try {
        const resource = this.getNodeParameter('resource', i) as string;
        const operation = this.getNodeParameter('operation', i) as string;
        let json: IDataObject;

        if (resource === 'task' && operation === 'pay') {
          const destination = this.getNodeParameter('destination', i) as string;
          const amount = this.getNodeParameter('amount', i) as string;
          const fields = this.getNodeParameter('payFields', i, {}) as IDataObject;
          const outcome = await runTask(i, 'payment', dropEmpty({ destination, amount, assetCode: fields.assetCode, assetIssuer: fields.assetIssuer, memo: fields.memo, idempotencyKey: fields.idempotencyKey }));
          json = { ...outcome } as IDataObject;
          if (outcome.status === 'pending_approval') {
            const held = findHeldApproval(await listApprovals(), 'payment', amount, destination);
            json.approvalId = held?.id ?? null;
            if (held && this.getNodeParameter('waitForApproval', i, false)) {
              json.decision = await waitForDecision(i, held.id);
            }
          }
        } else if (resource === 'task' && operation === 'balance') {
          json = { ...(await runTask(i, 'balance_check', { accountId: this.getNodeParameter('accountId', i) })) } as IDataObject;
        } else if (resource === 'task' && operation === 'run') {
          const raw = this.getNodeParameter('payload', i, '{}');
          let payload: Record<string, unknown>;
          try {
            payload = (typeof raw === 'string' ? JSON.parse(raw || '{}') : raw) as Record<string, unknown>;
          } catch {
            throw new NodeOperationError(this.getNode(), 'Payload must be valid JSON', { itemIndex: i });
          }
          json = { ...(await runTask(i, this.getNodeParameter('taskType', i) as string, payload)) } as IDataObject;
        } else if (resource === 'approval' && operation === 'list') {
          for (const a of await listApprovals()) out.push({ json: a as unknown as IDataObject, pairedItem: { item: i } });
          continue;
        } else if (resource === 'approval' && (operation === 'approve' || operation === 'deny')) {
          const id = encodeURIComponent(this.getNodeParameter('approvalId', i) as string);
          json = await callApi('POST', `/approvals/${id}`, { decision: operation });
        } else if (resource === 'approval' && operation === 'wait') {
          json = await waitForDecision(i, this.getNodeParameter('approvalId', i) as string);
        } else if (resource === 'agent' && operation === 'spending') {
          json = await callApi('GET', '/spending');
        } else if (resource === 'agent' && operation === 'results') {
          json = await callApi('GET', `/status?limit=${this.getNodeParameter('limit', i, 10) as number}`);
        } else if (resource === 'agent' && (operation === 'pause' || operation === 'resume')) {
          json = await callApi('POST', `/admin/${operation}`, {});
        } else {
          throw new NodeOperationError(this.getNode(), `Unsupported operation ${resource}/${operation}`, { itemIndex: i });
        }

        out.push({ json, pairedItem: { item: i } });
      } catch (err) {
        if (this.continueOnFail()) {
          out.push({ json: { error: (err as Error).message }, pairedItem: { item: i } });
          continue;
        }
        throw err;
      }
    }

    return [out];
  }
}
