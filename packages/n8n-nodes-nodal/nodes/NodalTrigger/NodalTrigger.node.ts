import {
  NodeConnectionTypes,
  type IDataObject,
  type INodeType,
  type INodeTypeDescription,
  type IWebhookFunctions,
  type IWebhookResponseData,
} from 'n8n-workflow';
import { classifyWebhook, verifyNodalSignature } from '../shared';

/**
 * Starts a workflow when the Nodal agent sends a webhook (set the agent's
 * WEBHOOK_URL to this node's production URL). Signatures are verified with
 * the credential's Webhook Secret when it is set.
 */
export class NodalTrigger implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'Nodal Trigger',
    name: 'nodalTrigger',
    icon: 'file:../Nodal/nodal.svg',
    group: ['trigger'],
    version: 1,
    description: 'Starts the workflow on Nodal agent events: held payments, completed or failed tasks',
    defaults: { name: 'Nodal Trigger' },
    inputs: [],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: 'nodalApi', required: false }],
    webhooks: [
      {
        name: 'default',
        httpMethod: 'POST',
        responseMode: 'onReceived',
        path: 'nodal',
      },
    ],
    properties: [
      {
        displayName: 'Events',
        name: 'events',
        type: 'multiOptions',
        options: [
          { name: 'Payment Held for Approval', value: 'pending_approval' },
          { name: 'Task Succeeded', value: 'task_succeeded' },
          { name: 'Task Failed', value: 'task_failed' },
          { name: 'Other Agent Event', value: 'event' },
        ],
        default: ['pending_approval', 'task_succeeded', 'task_failed'],
        description: 'Which webhook deliveries start the workflow',
      },
    ],
  };

  async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
    const req = this.getRequestObject() as unknown as {
      rawBody?: Buffer;
      body: unknown;
      headers: Record<string, string | string[] | undefined>;
    };
    const res = this.getResponseObject();
    const header = (name: string) => {
      const v = req.headers[name];
      return Array.isArray(v) ? v[0] : v;
    };

    let secret = '';
    try {
      const creds = (await this.getCredentials('nodalApi')) as IDataObject;
      secret = (creds.webhookSecret as string | undefined) ?? '';
    } catch {
      // No credential attached — accept unsigned deliveries.
    }
    if (secret) {
      const raw = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body);
      if (!verifyNodalSignature(secret, raw, header('x-nodal-timestamp'), header('x-nodal-signature'))) {
        res.status(401).json({ error: 'Invalid signature' });
        return { noWebhookResponse: true };
      }
    }

    const kind = classifyWebhook(req.body);
    const events = this.getNodeParameter('events', []) as string[];
    if (!events.includes(kind)) return { webhookResponse: { ignored: kind } };

    return {
      workflowData: [
        [
          {
            json: {
              kind,
              deliveryId: header('x-nodal-delivery-id') ?? null,
              body: req.body as IDataObject,
            },
          },
        ],
      ],
    };
  }
}
