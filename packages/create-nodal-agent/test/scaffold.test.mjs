import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildEnv, render, scaffold, TEMPLATES, validateProjectName } from '../lib/scaffold.mjs';

test('validateProjectName', () => {
  assert.equal(validateProjectName('my-agent'), null);
  assert.ok(validateProjectName('My Agent'));
  assert.ok(validateProjectName(''));
});

test('render leaves unknown placeholders alone', () => {
  assert.equal(render('{{name}} {{other}}', { name: 'x' }), 'x {{other}}');
});

test('buildEnv uses network defaults', () => {
  const env = buildEnv({ network: 'testnet', secret: 'SABC' });
  assert.match(env, /STELLAR_NETWORK=testnet/);
  assert.match(env, /HORIZON_URL=https:\/\/horizon-testnet\.stellar\.org/);
  assert.match(env, /AGENT_SECRET_KEY=SABC/);
});

for (const template of Object.keys(TEMPLATES)) {
  test(`scaffolds ${template}`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cna-'));
    try {
      const target = join(dir, 'proj');
      await scaffold({ targetDir: target, template, vars: { name: 'proj', network: 'testnet', nodalVersion: '^1.0.0' } });
      const files = await readdir(target);
      assert.ok(files.includes('.gitignore'));
      assert.ok(files.includes('package.json'));
      const pkg = JSON.parse(await readFile(join(target, 'package.json'), 'utf8'));
      assert.equal(pkg.name, 'proj');
      assert.ok(pkg.scripts.start);
      assert.doesNotMatch(JSON.stringify(pkg), /\{\{/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
}

test('refuses a non-empty directory', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cna-'));
  try {
    await writeFile(join(dir, 'x'), '');
    await assert.rejects(scaffold({ targetDir: dir, template: 'x402-buyer', vars: {} }), /not empty/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
