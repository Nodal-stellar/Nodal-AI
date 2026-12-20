/**
 * backend/tools/plugins.ts
 *
 * Third-party tools published to npm as `nodal-tool-*` packages.
 *
 * Configure with:
 *   NODAL_PLUGINS=nodal-tool-echo,nodal-tool-foo        packages to load
 *   NODAL_PLUGIN_ALLOWLIST=nodal-tool-echo,nodal-tool-foo:<sha256 of the entry file>
 *
 * A plugin loads only when it is listed in BOTH variables. An allow-list entry
 * may pin the SHA-256 of the package's entry file (`name:hex`); when pinned, a
 * package whose file differs is refused, so an updated or tampered release does
 * not load until the operator re-pins it.
 *
 * A plugin exports (default export, or `plugin`) an object of this shape:
 *   { name, description, inputSchema (zod), valueMoving, amountField?, execute(input, ctx) }
 *
 * `ctx` is the same restricted ToolContext every tool gets: a correlation id, a
 * logger, the network name and `assertWithinSpendingLimit`. A plugin never receives
 * the signer or the secret key. A value-moving plugin MUST name `amountField`, the
 * payload field holding the amount; the loader checks that amount against the
 * spending limit before `execute` runs, and the task type joins the value-moving set
 * the approval gate uses, so limits and human approval apply as for built-in tools.
 *
 * A plugin runs in the agent's process with its privileges. The allow-list and
 * pinning are the trust boundary: only allow code you have reviewed.
 */

import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import type { ZodType } from 'zod';
import type { AgentTool, ToolContext } from './AgentTool';

const PLUGIN_PACKAGE = /^nodal-tool-[a-z0-9][a-z0-9-]*$/;
const TASK_NAME = /^[a-z][a-z0-9_]{1,40}$/;

export interface PluginModule {
  name: string;
  description: string;
  inputSchema: ZodType<unknown, unknown>;
  valueMoving: boolean;
  amountField?: string;
  execute(input: unknown, ctx: ToolContext): Promise<unknown>;
}

export interface AllowEntry {
  name: string;
  sha256?: string;
}

export function parseAllowlist(raw: string | undefined): AllowEntry[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [name = '', sha256] = s.split(':');
      return sha256 ? { name, sha256: sha256.toLowerCase() } : { name };
    });
}

/** Throws unless `mod` honours the plugin contract. */
export function validatePlugin(mod: unknown): PluginModule {
  const m = mod as Partial<PluginModule> | null;
  if (!m || typeof m !== 'object') throw new Error('plugin does not export an object');
  if (typeof m.name !== 'string' || !TASK_NAME.test(m.name)) {
    throw new Error('plugin name must be lowercase letters, digits and underscores (2-41 chars)');
  }
  if (typeof m.description !== 'string' || !m.description) throw new Error('plugin needs a description');
  if (!m.inputSchema || typeof (m.inputSchema as { parse?: unknown }).parse !== 'function') {
    throw new Error('plugin needs a zod inputSchema');
  }
  if (typeof m.valueMoving !== 'boolean') throw new Error('plugin must declare valueMoving true or false');
  if (typeof m.execute !== 'function') throw new Error('plugin needs an execute function');
  if (m.valueMoving && (typeof m.amountField !== 'string' || !m.amountField)) {
    throw new Error('a value-moving plugin must name its amountField');
  }
  return m as PluginModule;
}

/** Adapts a validated plugin to AgentTool, enforcing the spending limit for value movers. */
export function toAgentTool(plugin: PluginModule): AgentTool<unknown, unknown> {
  return {
    name: plugin.name,
    description: plugin.description,
    inputSchema: plugin.inputSchema,
    valueMoving: plugin.valueMoving,
    execute: async (input, ctx) => {
      if (plugin.valueMoving) {
        ctx.assertWithinSpendingLimit((input as Record<string, unknown>)[plugin.amountField!]);
      }
      return plugin.execute(input, ctx);
    },
  };
}

export interface LoadedPlugin {
  packageName: string;
  tool: AgentTool<unknown, unknown>;
}

/**
 * Loads every configured plugin. A plugin that fails any check is skipped and
 * reported through `onError`; it never stops the agent from starting.
 */
export function loadPlugins(
  env: NodeJS.ProcessEnv = process.env,
  onError: (packageName: string, err: Error) => void = () => {},
  requireFn: NodeRequire = require
): LoadedPlugin[] {
  const wanted = (env['NODAL_PLUGINS'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const allow = parseAllowlist(env['NODAL_PLUGIN_ALLOWLIST']);
  const loaded: LoadedPlugin[] = [];

  for (const packageName of wanted) {
    try {
      if (!PLUGIN_PACKAGE.test(packageName)) throw new Error('package name must match nodal-tool-*');
      const entry = allow.find((a) => a.name === packageName);
      if (!entry) throw new Error('not in NODAL_PLUGIN_ALLOWLIST');
      if (entry.sha256) {
        const digest = createHash('sha256').update(readFileSync(requireFn.resolve(packageName))).digest('hex');
        if (digest !== entry.sha256) throw new Error('entry file does not match the pinned sha256');
      }
      const exported = requireFn(packageName) as { default?: unknown; plugin?: unknown };
      const plugin = validatePlugin(exported.default ?? exported.plugin ?? exported);
      loaded.push({ packageName, tool: toAgentTool(plugin) });
    } catch (err) {
      onError(packageName, err instanceof Error ? err : new Error(String(err)));
    }
  }
  return loaded;
}
