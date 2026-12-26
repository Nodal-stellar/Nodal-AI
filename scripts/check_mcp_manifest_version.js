#!/usr/bin/env node
/**
 * scripts/check_mcp_manifest_version.js
 *
 * Verifies that server.json's `version` field matches `package.json`.
 * Exits 1 (and prints a clear error) when they differ so CI fails fast.
 *
 * Usage:
 *   node scripts/check_mcp_manifest_version.js
 */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

function readJson(relPath) {
  const absPath = path.join(root, relPath);
  try {
    return JSON.parse(fs.readFileSync(absPath, 'utf8'));
  } catch (err) {
    console.error(`ERROR: could not read ${relPath}: ${err.message}`);
    process.exit(1);
  }
}

const pkg = readJson('package.json');
const manifest = readJson('server.json');

const pkgVersion = pkg.version;
const manifestVersion = manifest.version;

if (!pkgVersion) {
  console.error('ERROR: package.json does not contain a "version" field.');
  process.exit(1);
}

if (!manifestVersion) {
  console.error('ERROR: server.json does not contain a "version" field.');
  process.exit(1);
}

if (pkgVersion !== manifestVersion) {
  console.error(
    `ERROR: version mismatch — package.json says "${pkgVersion}" but server.json says "${manifestVersion}".\n` +
    `       Update server.json's "version" (and its packages[].version) to match package.json before merging.`,
  );
  process.exit(1);
}

// Also check the package entry version inside the packages array, if present.
const packages = manifest.packages ?? [];
for (let i = 0; i < packages.length; i++) {
  const pkgEntry = packages[i];
  if (pkgEntry.version && pkgEntry.version !== pkgVersion) {
    console.error(
      `ERROR: version mismatch — package.json says "${pkgVersion}" but server.json packages[${i}].version says "${pkgEntry.version}".\n` +
      `       Update server.json's packages[${i}].version to match package.json before merging.`,
    );
    process.exit(1);
  }
}

console.log(`OK: server.json version "${manifestVersion}" matches package.json.`);
