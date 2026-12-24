/**
 * tests/n8n_nodes_nodal.test.ts
 *
 * Pure helpers of packages/n8n-nodes-nodal (the n8n node itself needs an n8n
 * runtime; these cover the logic it relies on), plus package metadata n8n
 * requires for community nodes.
 */

import { describe, it, expect } from 'vitest';
import { createHmac } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import {
  baseUrl,
  classifyWebhook,
  findHeldApproval,
  mcpToolCall,
  parseMcpResponse,
  verifyNodalSignature,
} from '../packages/n8n-nodes-nodal/nodes/shared';

describe('n8n-nodes-nodal helpers', () => {
  it('normalizes base URLs', () => {
    expect(baseUrl('http://localhost:3000///')).toBe('http://localhost:3000');
  });

  it('verifies Nodal webhook signatures within the tolerance window', () => {
    const body = '{"success":true}';
    const ts = '1700000000';
    const sig = createHmac('sha256', 's3cret').update(`${ts}.${body}`).digest('hex');
    const now = 1_700_000_000_000;
    expect(verifyNodalSignature('s3cret', body, ts, sig, now)).toBe(true);
    expect(verifyNodalSignature('wrong', body, ts, sig, now)).toBe(false);
    expect(verifyNodalSignature('s3cret', body + ' ', ts, sig, now)).toBe(false);
    expect(verifyNodalSignature('s3cret', body, ts, sig, now + 10 * 60_000)).toBe(false);
    expect(verifyNodalSignature('s3cret', body, undefined, sig, now)).toBe(false);
  });

  it('builds MCP tool calls without empty fields', () => {
    expect(mcpToolCall('payment', { destination: 'G1', amount: '5', memo: '' }, 'id-1')).toEqual({
      jsonrpc: '2.0',
      id: 'id-1',
      method: 'tools/call',
      params: { name: 'payment', arguments: { destination: 'G1', amount: '5' } },
    });
  });

  it('parses MCP responses', () => {
    expect(parseMcpResponse({ result: { content: [{ type: 'text', text: '{"hash":"abc"}' }] } })).toEqual({
      status: 'success',
      data: { hash: 'abc' },
    });
    expect(parseMcpResponse({ error: { message: 'payment requires human approval — awaiting approval' } }).status).toBe(
      'pending_approval'
    );
    expect(parseMcpResponse({ error: { message: 'boom' } })).toEqual({ status: 'failed', message: 'boom' });
  });

  it('finds the approval the agent just created', () => {
    const approvals = [
      { id: 'old', taskType: 'payment', amount: '5', createdAt: 1, payload: { destination: 'G1' } },
      { id: 'other-dest', taskType: 'payment', amount: '5', createdAt: 3, payload: { destination: 'G2' } },
      { id: 'new', taskType: 'payment', amount: '5.0', createdAt: 2, payload: { destination: 'G1' } },
    ];
    expect(findHeldApproval(approvals, 'payment', '5', 'G1')?.id).toBe('new');
    expect(findHeldApproval(approvals, 'payment', '6', 'G1')).toBeUndefined();
  });

  it('classifies webhook bodies', () => {
    expect(classifyWebhook({ success: false, data: { status: 'pending_approval' } })).toBe('pending_approval');
    expect(classifyWebhook({ success: true })).toBe('task_succeeded');
    expect(classifyWebhook({ success: false })).toBe('task_failed');
    expect(classifyWebhook({ event: 'trigger_fired' })).toBe('event');
  });

  it('package.json declares what n8n needs to load and list the nodes', () => {
    const pkgDir = path.resolve(__dirname, '../packages/n8n-nodes-nodal');
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
    expect(pkg.name).toBe('n8n-nodes-nodal');
    expect(pkg.keywords).toContain('n8n-community-node-package');
    expect(pkg.n8n.n8nNodesApiVersion).toBe(1);
    for (const compiled of [...pkg.n8n.credentials, ...pkg.n8n.nodes] as string[]) {
      const source = compiled.replace(/^dist\//, '').replace(/\.js$/, '.ts');
      expect(fs.existsSync(path.join(pkgDir, source))).toBe(true);
    }
  });
});
