#!/usr/bin/env node
// npm create nodal-agent@latest [dir] [--template <name>] [--network testnet|futurenet|mainnet]
//                                     [--no-install] [--no-fund] [--yes]
import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { basename, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { fundWithFriendbot, randomKeypair } from '../lib/keys.mjs';
import { buildEnv, NETWORKS, scaffold, TEMPLATES, validateProjectName } from '../lib/scaffold.mjs';

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code) => (s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = c(1);
const dim = c(2);
const green = c(32);
const cyan = c(36);
const red = c(31);

const HELP = `
${bold('create-nodal-agent')} — scaffold a Nodal AI agent project

Usage: npm create nodal-agent@latest [dir] -- [options]

Options:
  -t, --template <name>   ${Object.keys(TEMPLATES).join(' | ')}
  -n, --network <name>    testnet (default) | futurenet | mainnet
      --no-install        skip npm install
      --no-fund           do not create/fund a key via Friendbot
  -y, --yes               accept defaults, no prompts
  -h, --help
`;

function fail(message) {
  console.error(red(`✗ ${message}`));
  process.exit(1);
}

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    template: { type: 'string', short: 't' },
    network: { type: 'string', short: 'n' },
    'no-install': { type: 'boolean', default: false },
    'no-fund': { type: 'boolean', default: false },
    yes: { type: 'boolean', short: 'y' },
    help: { type: 'boolean', short: 'h' },
  },
});
if (opts.help) {
  console.log(HELP);
  process.exit(0);
}
const install = !opts['no-install'];
const fund = !opts['no-fund'];
const interactive = !opts.yes && process.stdin.isTTY;

const rl = interactive ? createInterface({ input: process.stdin, output: process.stdout }) : null;

async function ask(question, fallback) {
  if (!rl) return fallback;
  const answer = (await rl.question(`${question} ${dim(`(${fallback})`)} `)).trim();
  return answer || fallback;
}

async function choose(question, choices, fallback) {
  if (!rl) return fallback;
  const keys = Object.keys(choices);
  console.log(bold(question));
  keys.forEach((k, i) => console.log(`  ${cyan(String(i + 1))}. ${k} ${dim(choices[k])}`));
  for (;;) {
    const answer = (await rl.question(`Choose 1-${keys.length} ${dim(`(${fallback})`)} `)).trim();
    if (!answer) return fallback;
    const byIndex = keys[Number(answer) - 1];
    if (byIndex) return byIndex;
    if (keys.includes(answer)) return answer;
  }
}

async function main() {
  console.log(bold('\n◆ create-nodal-agent\n'));

  const dirArg = positionals[0] ?? (await ask('Project directory?', 'my-nodal-agent'));
  const targetDir = resolve(dirArg);
  const name = basename(targetDir).toLowerCase();
  const nameError = validateProjectName(name);
  if (nameError) fail(`${name}: ${nameError}`);

  const template =
    opts.template ?? (await choose('Template?', TEMPLATES, 'x402-buyer'));
  if (!(template in TEMPLATES)) fail(`Unknown template "${template}". Use: ${Object.keys(TEMPLATES).join(', ')}`);

  const networkChoices = {
    testnet: 'free test XLM via Friendbot (recommended)',
    futurenet: 'preview of upcoming protocol features',
    mainnet: 'real funds — you supply the key',
  };
  const network = opts.network ?? (await choose('Network?', networkChoices, 'testnet'));
  if (!(network in NETWORKS)) fail(`Unknown network "${network}"`);
  rl?.close();

  await scaffold({
    targetDir,
    template,
    vars: { name, network, nodalVersion: process.env.NODAL_AI_SPEC ?? '^1.0.0' },
  });
  console.log(`${green('✓')} Created ${bold(name)} from ${cyan(template)}`);

  // Keys: testnet/futurenet get a fresh funded key; mainnet keys are never generated here.
  let secret;
  let funded = false;
  // The Telegram bridge talks to an existing agent over HTTP and holds no key.
  const needsKey = template !== 'telegram-approvals';
  if (needsKey && network !== 'mainnet' && fund) {
    const kp = randomKeypair();
    secret = kp.secret;
    funded = await fundWithFriendbot(network, kp.publicKey);
    console.log(
      funded
        ? `${green('✓')} Funded ${kp.publicKey} via Friendbot`
        : `${dim('!')} Friendbot unavailable — fund ${kp.publicKey} later with Friendbot`
    );
  }
  const extra =
    template === 'telegram-approvals'
      ? { AGENT_URL: 'http://localhost:3000', ADMIN_API_TOKEN: '', TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '' }
      : {};
  await writeFile(resolve(targetDir, '.env'), buildEnv({ network, secret, extra }), { mode: 0o600 });
  console.log(`${green('✓')} Wrote .env`);

  if (install) {
    console.log(dim('\nInstalling dependencies…'));
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const res = spawnSync(npm, ['install', '--no-fund', '--no-audit'], {
      cwd: targetDir,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    if (res.status !== 0) console.log(red('npm install failed — run it yourself in the project.'));
  }

  const rel = relative(process.cwd(), targetDir) || '.';
  console.log(bold('\nNext steps:\n'));
  console.log(`  cd ${rel}`);
  if (!install) console.log('  npm install');
  if (template === 'telegram-approvals') console.log('  # fill in the Telegram and agent values in .env');
  else if (!secret) console.log('  # set AGENT_SECRET_KEY in .env');
  console.log('  npm start\n');
  console.log(dim(`Docs and examples: https://github.com/Nodal-stellar/Nodal-AI`));
  if (network === 'mainnet') console.log(red('Mainnet moves real funds. Set spending limits before you start.'));
}

main().catch((err) => fail(err instanceof Error ? err.message : String(err)));
