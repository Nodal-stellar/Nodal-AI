/**
 * tests/feature_status.test.ts
 *
 * Contract test for #1016 — the README "Feature Status" table must match
 * docs/features.json row for row, so users can tell which features are
 * stable, beta, experimental or simulated.
 *
 * Both files are read as text, like tests/docs_sync.test.ts.
 */

import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..');

const STATUSES = ['stable', 'beta', 'experimental', 'simulated'];

interface FeatureEntry {
  feature: string;
  status: string;
  notes: string;
}

function read(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

/** Rows of the markdown table under "## Feature Status", up to the next heading. */
function readmeRows(): string[][] {
  const src = read('README.md');
  const heading = '## Feature Status';
  const start = src.indexOf(heading);
  if (start === -1) throw new Error(`"${heading}" not found in README.md`);
  const rest = src.slice(start + heading.length);
  const nextHeading = rest.search(/^#{1,6} /m);
  const section = nextHeading === -1 ? rest : rest.slice(0, nextHeading);
  return section
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .slice(2) // header and separator
    .map((line) =>
      line
        .slice(1, -1)
        .split('|')
        .map((cell) => cell.trim())
    );
}

describe('README feature-status table stays in sync with docs/features.json', () => {
  const features = JSON.parse(read('docs/features.json')) as FeatureEntry[];

  it('lists at least one feature of each status', () => {
    for (const status of STATUSES) {
      expect(features.some((f) => f.status === status)).toBe(true);
    }
  });

  it('uses only known statuses', () => {
    for (const f of features) {
      expect(STATUSES).toContain(f.status);
    }
  });

  it('README table matches features.json row for row', () => {
    expect(readmeRows()).toEqual(features.map((f) => [f.feature, `\`${f.status}\``, f.notes]));
  });
});
