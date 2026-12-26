/**
 * backend/ai/toolDocs.ts
 *
 * Generates the task-type reference (docs/guide/task-types/) from the tool
 * registry: one page per registered tool with its description, value-moving
 * flag, input schema table, example payload and the errors it can return.
 *
 * Usage:
 *   npm run tools:docs         # Regenerate docs/guide/task-types/
 *   npm run tools:docs:check   # CI: fail on a tool without a description,
 *                              # example or page
 */

import * as fs from 'fs';
import * as path from 'path';

import { createBuiltinTools } from '../tools/builtin';
import { generateToolSchemas, type ToolSchema } from './toolSchemas';
import { TOOL_EXAMPLES } from './toolExamples';

// ─── Configuration ────────────────────────────────────────────────────────────

const DOCS_OUTPUT_DIR = path.join('docs', 'guide', 'task-types');
const INDEX_FILE = 'index.md';

type JsonSchema = Record<string, unknown>;

// ─── Schema → table ──────────────────────────────────────────────────────────

/** Short type label for a JSON Schema node, e.g. `string`, `'add' \| 'remove'`, `object[]`. */
function typeLabel(schema: JsonSchema): string {
  if ('const' in schema) return `'${String(schema.const)}'`;
  if (Array.isArray(schema.enum)) return schema.enum.map((v) => `'${String(v)}'`).join(' \\| ');
  const variants = (schema.anyOf ?? schema.oneOf) as JsonSchema[] | undefined;
  if (Array.isArray(variants)) {
    const labels = [...new Set(variants.map(typeLabel))];
    return labels.join(' \\| ');
  }
  if (Array.isArray(schema.type)) return schema.type.join(' \\| ');
  if (schema.type === 'array') {
    const items = (schema.items ?? {}) as JsonSchema;
    return `${typeLabel(items)}[]`;
  }
  if (typeof schema.type === 'string') return schema.type;
  if ('$ref' in schema || 'allOf' in schema) return 'object';
  return 'any';
}

/** Constraints worth showing a caller (lengths, ranges, formats); patterns are left out. */
function constraints(schema: JsonSchema): string {
  const notes: string[] = [];
  if (typeof schema.format === 'string') notes.push(`format: ${schema.format}`);
  if (typeof schema.minLength === 'number' && schema.minLength === schema.maxLength) {
    notes.push(`exactly ${schema.minLength} chars`);
  } else {
    if (typeof schema.minLength === 'number') notes.push(`min length ${schema.minLength}`);
    if (typeof schema.maxLength === 'number') notes.push(`max length ${schema.maxLength}`);
  }
  if (typeof schema.minimum === 'number') notes.push(`min ${schema.minimum}`);
  if (typeof schema.exclusiveMinimum === 'number') notes.push(`> ${schema.exclusiveMinimum}`);
  if (typeof schema.maximum === 'number' && schema.maximum < Number.MAX_SAFE_INTEGER) {
    notes.push(`max ${schema.maximum}`);
  }
  if (typeof schema.minItems === 'number') notes.push(`min ${schema.minItems} items`);
  if (typeof schema.maxItems === 'number') notes.push(`max ${schema.maxItems} items`);
  return notes.join(', ');
}

interface Row {
  field: string;
  type: string;
  required: boolean;
  defaultValue: string;
  notes: string;
}

/** Flatten an object schema into rows, descending into nested objects up to `depth` levels. */
function rows(schema: JsonSchema, prefix = '', depth = 2): Row[] {
  const properties = (schema.properties ?? {}) as Record<string, JsonSchema>;
  const required = new Set((schema.required ?? []) as string[]);
  return Object.entries(properties).flatMap(([name, prop]) => {
    const field = `${prefix}${name}`;
    const row: Row = {
      field,
      type: typeLabel(prop),
      required: required.has(name),
      defaultValue: 'default' in prop ? `\`${JSON.stringify(prop.default)}\`` : '',
      notes: constraints(prop),
    };
    const items = prop.type === 'array' ? (prop.items as JsonSchema | undefined) : undefined;
    if (depth > 1 && prop.type === 'object' && prop.properties) {
      return [row, ...rows(prop, `${field}.`, depth - 1)];
    }
    if (depth > 1 && items?.type === 'object' && items.properties) {
      return [row, ...rows(items, `${field}[].`, depth - 1)];
    }
    return [row];
  });
}

function table(schema: JsonSchema): string {
  const body = rows(schema).map(
    (r) =>
      `| \`${r.field}\` | ${r.type} | ${r.required ? 'yes' : 'no'} | ${r.defaultValue} | ${r.notes} |`
  );
  if (body.length === 0) return 'No fields.\n';
  return (
    [
      '| Field | Type | Required | Default | Notes |',
      '| --- | --- | --- | --- | --- |',
      ...body,
    ].join('\n') + '\n'
  );
}

/** Input section: one table, one per `oneOf`/`anyOf` variant, or a note when the tool takes no input. */
function inputSection(schema: JsonSchema): string {
  const variants = (schema.oneOf ?? schema.anyOf) as JsonSchema[] | undefined;
  if (Array.isArray(variants) && variants.every((v) => v.type === 'object')) {
    return variants
      .map((variant, i) => {
        const action = (variant.properties as Record<string, JsonSchema> | undefined)?.action;
        const title =
          action && 'const' in action
            ? `\`action: '${String(action.const)}'\``
            : `Variant ${i + 1}`;
        return `### ${title}\n\n${table(variant)}`;
      })
      .join('\n');
  }
  if (schema.type !== 'object') {
    return 'Takes no input. Any payload is accepted and ignored.\n';
  }
  return table(schema);
}

function errorsSection(tool: ToolSchema): string {
  const lines = [
    '- A payload that does not match the input schema fails before the tool runs; ' +
      '`result.error` names the field that failed.',
    '- `NETWORK_TIMEOUT` and `RATE_LIMIT_ERROR` when Horizon, Soroban RPC or a remote ' +
      'service is slow or throttling.',
  ];
  if (tool.value_moving) {
    lines.push(
      '- `AGENT_PAUSED` while the kill switch is engaged.',
      '- `PENDING_APPROVAL` when the amount is above its approval threshold or the task sets ' +
        '`requireApproval`; nothing is signed until it is approved.',
      '- `POLICY_VIOLATION` when a destination is not allowed by `PAYMENT_DESTINATION_POLICY`.',
      '- A spending-limit rejection when the amount would exceed `AGENT_SPENDING_LIMIT` or ' +
        '`SPENDING_LIMITS` for its asset.',
      '- `INSUFFICIENT_FUNDS` and `TRANSACTION_FAILURE` when the network rejects the transaction.'
    );
  }
  lines.push(
    '',
    'Every `errorType` value is listed in the `ErrorType` enum in `backend/errors.ts`.'
  );
  return lines.join('\n') + '\n';
}

// ─── Pages ──────────────────────────────────────────────────────────────────

/** Markdown page for one tool. */
export function renderToolPage(tool: ToolSchema, example: unknown): string {
  const task = { type: tool.name, payload: example };
  return [
    `# \`${tool.name}\``,
    '',
    '<!-- Generated by `npm run tools:docs` from backend/tools/builtin.ts. Do not edit. -->',
    '',
    tool.description,
    '',
    `**Value-moving:** ${tool.value_moving ? 'yes. It can move funds out of the agent account.' : 'no'}`,
    '',
    '## Input',
    '',
    inputSection(tool.input_schema),
    '## Example',
    '',
    '```json',
    JSON.stringify(task, null, 2),
    '```',
    '',
    'Run it with `agent.run(task)`.',
    '',
    '## Errors',
    '',
    errorsSection(tool),
  ].join('\n');
}

/** Index page listing every tool. */
export function renderIndex(tools: ToolSchema[]): string {
  const sorted = [...tools].sort((a, b) => a.name.localeCompare(b.name));
  return [
    '# Task Type Reference',
    '',
    '<!-- Generated by `npm run tools:docs` from backend/tools/builtin.ts. Do not edit. -->',
    '',
    `Every task type the agent runs, generated from the tool registry and its input schemas (${tools.length} tools).`,
    '',
    '| Task type | Value-moving | Description |',
    '| --- | --- | --- |',
    ...sorted.map(
      (t) =>
        `| [\`${t.name}\`](./${t.name}.md) | ${t.value_moving ? 'yes' : 'no'} | ${t.description} |`
    ),
    '',
  ].join('\n');
}

// ─── Check and write ─────────────────────────────────────────────────────────

/**
 * Problems that must fail CI: a tool without a description or example, an
 * example its own schema rejects, an example for an unknown tool, or a missing
 * page.
 */
export function checkToolDocs(outputDir = path.join(process.cwd(), DOCS_OUTPUT_DIR)): string[] {
  const errors: string[] = [];
  const tools = createBuiltinTools();
  const names = new Set(tools.map((t) => t.name as string));

  for (const tool of tools) {
    if (!tool.description || tool.description.trim() === '') {
      errors.push(`Tool '${tool.name}' has no description`);
    }
    if (!(tool.name in TOOL_EXAMPLES)) {
      errors.push(`Tool '${tool.name}' has no example in backend/ai/toolExamples.ts`);
    } else {
      const parsed = tool.inputSchema.safeParse(TOOL_EXAMPLES[tool.name]);
      if (!parsed.success) {
        errors.push(
          `Example for '${tool.name}' does not match its input schema: ${parsed.error.message}`
        );
      }
    }
    if (!fs.existsSync(path.join(outputDir, `${tool.name}.md`))) {
      errors.push(`No page for '${tool.name}'; run npm run tools:docs`);
    }
  }
  for (const name of Object.keys(TOOL_EXAMPLES)) {
    if (!names.has(name)) errors.push(`Example for unknown tool '${name}'`);
  }
  if (!fs.existsSync(path.join(outputDir, INDEX_FILE))) {
    errors.push(`No ${INDEX_FILE} in ${DOCS_OUTPUT_DIR}; run npm run tools:docs`);
  }
  return errors;
}

/** Write one page per tool plus the index. Pages of tools no longer registered are removed. */
export function writeToolDocs(outputDir = path.join(process.cwd(), DOCS_OUTPUT_DIR)): string[] {
  const { tools } = generateToolSchemas();
  fs.mkdirSync(outputDir, { recursive: true });

  const expected = new Set([INDEX_FILE, ...tools.map((t) => `${t.name}.md`)]);
  for (const file of fs.readdirSync(outputDir)) {
    if (file.endsWith('.md') && !expected.has(file)) fs.unlinkSync(path.join(outputDir, file));
  }

  const written: string[] = [];
  for (const tool of tools) {
    const file = path.join(outputDir, `${tool.name}.md`);
    fs.writeFileSync(file, renderToolPage(tool, TOOL_EXAMPLES[tool.name] ?? {}), 'utf-8');
    written.push(file);
  }
  const index = path.join(outputDir, INDEX_FILE);
  fs.writeFileSync(index, renderIndex(tools), 'utf-8');
  written.push(index);
  return written;
}

// ─── CLI Interface ────────────────────────────────────────────────────────────

function main(): void {
  if (process.argv.slice(2).includes('--check')) {
    const errors = checkToolDocs();
    if (errors.length > 0) {
      process.stderr.write('Task-type reference check failed:\n');
      errors.forEach((err) => process.stderr.write(`  - ${err}\n`));
      process.exit(1);
    }
    process.stdout.write('Task-type reference check passed\n');
    process.exit(0);
  }

  const written = writeToolDocs();
  process.stdout.write(`Generated ${written.length} task-type pages in ${DOCS_OUTPUT_DIR}\n`);
}

// Run if executed directly
if (require.main === module) {
  main();
}
