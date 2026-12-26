/**
 * scripts/generate_llms_txt.mjs
 *
 * Writes llms.txt (overview + links) and llms-full.txt (every guide plus the
 * README API reference) for AI assistants. Runs as part of `npm run docs:build`;
 * VitePress then serves both files from the site root.
 *
 * Usage:
 *   node scripts/generate_llms_txt.mjs [outDir]   # default: docs/public
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://nodal-stellar.github.io/Nodal-AI/';
const REPO = 'https://github.com/Nodal-stellar/Nodal-AI/blob/main/';
const SECTIONS = { guide: 'Guides', tutorials: 'Tutorials', reference: 'Reference', design: 'Design' };
const FIRST = ['introduction', 'installation', 'quick-start']; // the rest is alphabetical

const outDir = resolve(process.argv[2] ?? join(ROOT, 'docs/public'));
const read = (path) => readFileSync(join(ROOT, path), 'utf8').replace(/\r\n/g, '\n');
const rank = (name) => (FIRST.includes(name) ? FIRST.indexOf(name) : FIRST.length);

/** Make relative links absolute, so they still work outside the page they came from. */
function absoluteLinks(markdown, file) {
  return markdown.replace(/\]\((?![a-z][a-z+.-]*:|#)([^)\s]+)\)/gi, (_, link) => {
    const [path, hash] = link.split('#');
    const target = path.startsWith('/')
      ? posix.join('docs', path)
      : posix.join(posix.dirname(file), path);
    const page = target.match(/^docs\/(.+)\.md$/);
    return `](${page ? `${SITE}${page[1]}.html` : REPO + target}${hash ? `#${hash}` : ''})`;
  });
}

function loadPage(file) {
  const [, frontmatter = '', body] = read(file).match(/^(?:---\n([\s\S]*?)\n---\n)?([\s\S]*)$/);
  const paragraph = body
    .replace(/^```[\s\S]*?^```/gm, '')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .find((block) => /^(?!\**Status)[A-Za-z`*[]/.test(block));
  const description =
    frontmatter.match(/^description:\s*["']?(.*?)["']?\s*$/m)?.[1] ??
    (paragraph ?? '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ');
  return {
    title: body.match(/^# (.+)$/m)?.[1] ?? file,
    description: description.match(/^.*?[.:](?=\s|$)/)?.[0].replace(/:$/, '.') ?? description,
    url: `${SITE}${file.slice('docs/'.length, -'.md'.length)}.html`,
    body: absoluteLinks(body.trim(), file),
  };
}

const sections = Object.entries(SECTIONS)
  .filter(([dir]) => existsSync(join(ROOT, 'docs', dir)))
  .map(([dir, heading]) => ({
    heading,
    pages: readdirSync(join(ROOT, 'docs', dir))
      .filter((name) => name.endsWith('.md'))
      .map((name) => name.slice(0, -3))
      .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
      .map((name) => loadPage(`docs/${dir}/${name}.md`)),
  }));

const api = read('README.md').match(/^## API Reference\n[\s\S]*?(?=^## |(?![\s\S]))/m)?.[0];
if (!api) throw new Error('README.md has no "## API Reference" section for llms-full.txt');

const intro = `# Nodal AI

> TypeScript agent kit for payments on the Stellar network: spending limits, human approvals, a kill switch, x402 and MPP payments, and an MCP server.

- Use \`PayFiAgent\` from \`backend/agent.ts\`; run work with \`agent.run({ type, payload })\`.
- Amounts are decimal strings (\`"1.5"\`), never numbers. Start on testnet.
- Keep \`AGENT_SECRET_KEY\` in the environment or a secret manager, never in code.
`;

const index = sections
  .map(({ heading, pages }) => {
    const links = pages.map((p) => `- [${p.title}](${p.url}): ${p.description}`);
    return `## ${heading}\n\n${links.join('\n')}\n`;
  })
  .join('\n');

const more = `## More

- [Full documentation in one file](${SITE}llms-full.txt): every page above plus the API reference.
- [TypeDoc API](${SITE}api/index.html): generated from the source.
- [HTTP API](${REPO}openapi.yaml): OpenAPI description of the agent server.
- [Runnable examples](https://github.com/Nodal-stellar/Nodal-AI/tree/main/scripts/examples): one script per task type.
`;

const full = sections
  .flatMap(({ pages }) => pages.map((p) => `Source: ${p.url}\n\n${p.body}\n`))
  .concat(`Source: ${REPO}README.md\n\n${absoluteLinks(api, 'README.md').trim().replace(/\n+---$/, '')}\n`)
  .join('\n---\n\n');

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'llms.txt'), `${intro}\n${index}\n${more}`);
writeFileSync(join(outDir, 'llms-full.txt'), `${intro}\n---\n\n${full}`);
