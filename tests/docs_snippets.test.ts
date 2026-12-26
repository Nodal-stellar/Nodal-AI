/**
 * tests/docs_snippets.test.ts
 *
 * Type-checks the TypeScript snippets in the cookbook (#1111). Every
 * ```ts block in docs/cookbook/*.md is extracted and compiled against the real
 * sources with the repo's tsconfig, so a recipe fails CI as soon as the API it
 * shows changes.
 *
 * Snippets are written the way the guides are: they import from
 * `./backend/...` relative to the repository root and may use top-level
 * `await`. Each one is therefore compiled as a virtual file in the root, with
 * its import lines kept at the top and the rest wrapped in an async function.
 *
 * Only the snippets' own diagnostics are checked. Nothing is executed.
 */

import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';

const ROOT = path.resolve(__dirname, '..');
const COOKBOOK = path.join(ROOT, 'docs', 'cookbook');

interface Snippet {
  recipe: string;
  /** Absolute path of the virtual file, with forward slashes as TypeScript reports it. */
  fileName: string;
  source: string;
}

/** The ```ts / ```typescript blocks of a markdown file, in order. */
function codeBlocks(markdown: string): string[] {
  return [...markdown.matchAll(/^```(?:ts|typescript)\s*\n([\s\S]*?)^```/gm)].map((m) => m[1]!);
}

/** Keep `import` lines at module scope and wrap the rest so top-level await compiles. */
function toModule(code: string): string {
  const lines = code.split('\n');
  const imports = lines.filter((line) => line.startsWith('import '));
  const body = lines.filter((line) => !line.startsWith('import '));
  return [
    ...imports,
    'export async function cookbookSnippet(): Promise<void> {',
    ...body,
    '}',
    '',
  ].join('\n');
}

function recipeFiles(): string[] {
  return fs
    .readdirSync(COOKBOOK)
    .filter((f) => f.endsWith('.md') && f !== 'index.md')
    .sort();
}

function snippets(): Snippet[] {
  return recipeFiles().flatMap((file) => {
    const recipe = file.replace(/\.md$/, '');
    const blocks = codeBlocks(fs.readFileSync(path.join(COOKBOOK, file), 'utf8'));
    return blocks.map((code, i) => ({
      recipe,
      fileName: path.join(ROOT, `__cookbook_${recipe}_${i}.ts`).replace(/\\/g, '/'),
      source: toModule(code),
    }));
  });
}

/** Compile the snippets together and return one message per error, prefixed with its recipe. */
function typeCheck(items: Snippet[]): string[] {
  const configFile = ts.readConfigFile(path.join(ROOT, 'tsconfig.json'), ts.sys.readFile);
  const options: ts.CompilerOptions = {
    ...ts.parseJsonConfigFileContent(configFile.config, ts.sys, ROOT).options,
    noEmit: true,
  };

  const virtual = new Map(items.map((s) => [s.fileName.toLowerCase(), s.source]));
  const lookup = (fileName: string): string | undefined =>
    virtual.get(fileName.replace(/\\/g, '/').toLowerCase());

  const host = ts.createCompilerHost(options);
  const getSourceFile = host.getSourceFile.bind(host);
  const fileExists = host.fileExists.bind(host);
  const readFile = host.readFile.bind(host);
  host.getSourceFile = (fileName, languageVersion, ...rest) => {
    const text = lookup(fileName);
    return text === undefined
      ? getSourceFile(fileName, languageVersion, ...rest)
      : ts.createSourceFile(fileName, text, languageVersion, true);
  };
  host.fileExists = (fileName) => lookup(fileName) !== undefined || fileExists(fileName);
  host.readFile = (fileName) => lookup(fileName) ?? readFile(fileName);

  const program = ts.createProgram(
    items.map((s) => s.fileName),
    options,
    host
  );

  return items.flatMap((s) => {
    const sourceFile = program.getSourceFile(s.fileName);
    if (!sourceFile) return [`${s.recipe}: snippet was not compiled`];
    return [
      ...program.getSyntacticDiagnostics(sourceFile),
      ...program.getSemanticDiagnostics(sourceFile),
    ].map((d) => `${s.recipe}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`);
  });
}

describe('cookbook', () => {
  it('has at least 15 recipes, each with a TypeScript snippet', () => {
    const files = recipeFiles();
    expect(files.length).toBeGreaterThanOrEqual(15);
    for (const file of files) {
      const blocks = codeBlocks(fs.readFileSync(path.join(COOKBOOK, file), 'utf8'));
      expect(blocks.length, `${file} has no \`\`\`ts block`).toBeGreaterThan(0);
    }
  });

  it('lists every recipe on the cookbook index', () => {
    const index = fs.readFileSync(path.join(COOKBOOK, 'index.md'), 'utf8');
    for (const file of recipeFiles()) {
      expect(index, `index.md does not link ${file}`).toContain(`(./${file})`);
    }
  });

  it('type-checks every snippet against the current sources', () => {
    expect(typeCheck(snippets())).toEqual([]);
  }, 120_000);
});
