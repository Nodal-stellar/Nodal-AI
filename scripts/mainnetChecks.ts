/**
 * scripts/mainnetChecks.ts
 *
 * `npm run doctor -- --mainnet`: readiness checks to run before going live.
 * Each check is a pure function of the environment, so it can be tested alone.
 * A `fail` makes the command exit non-zero; a `warn` is printed but does not.
 */

export type CheckStatus = 'pass' | 'warn' | 'fail';

export interface MainnetCheck {
  name: string;
  status: CheckStatus;
  detail: string;
  /** What to change when the check does not pass. */
  fix?: string;
}

type Env = Record<string, string | undefined>;

/** Mirrors MAINNET_SPENDING_CAP in backend/config.ts. */
export const MAINNET_SPENDING_CAP = 10_000;

const result = (
  name: string,
  status: CheckStatus,
  detail: string,
  fix?: string
): MainnetCheck => (fix ? { name, status, detail, fix } : { name, status, detail });

export function checkNetwork(env: Env): MainnetCheck {
  return env['STELLAR_NETWORK'] === 'mainnet'
    ? result('Network', 'pass', 'STELLAR_NETWORK=mainnet')
    : result('Network', 'fail', `STELLAR_NETWORK is "${env['STELLAR_NETWORK'] ?? ''}"`, 'Set STELLAR_NETWORK=mainnet');
}

export function checkApiToken(env: Env): MainnetCheck {
  const token = env['ADMIN_API_TOKEN'] ?? '';
  if (!token) {
    return result('API token', 'fail', 'ADMIN_API_TOKEN is not set', 'Set ADMIN_API_TOKEN to a random value of at least 32 characters');
  }
  return token.length >= 32
    ? result('API token', 'pass', 'ADMIN_API_TOKEN is set and long enough')
    : result('API token', 'fail', `ADMIN_API_TOKEN is only ${token.length} characters`, 'Use at least 32 random characters');
}

/** The pause endpoint needs the admin token, so a missing token means no reachable kill switch. */
export function checkKillSwitch(env: Env): MainnetCheck {
  return env['ADMIN_API_TOKEN']
    ? result('Kill switch reachable', 'pass', 'POST /admin/pause is available with ADMIN_API_TOKEN')
    : result('Kill switch reachable', 'fail', 'Nobody can call POST /admin/pause without ADMIN_API_TOKEN', 'Set ADMIN_API_TOKEN');
}

export function checkSpendingLimit(env: Env): MainnetCheck {
  const raw = env['AGENT_SPENDING_LIMIT'];
  const limit = Number(raw);
  if (!raw || !Number.isFinite(limit) || limit <= 0) {
    return result('Spending limit', 'fail', 'AGENT_SPENDING_LIMIT is missing or not a positive number', 'Set AGENT_SPENDING_LIMIT');
  }
  return limit <= MAINNET_SPENDING_CAP
    ? result('Spending limit', 'pass', `AGENT_SPENDING_LIMIT=${raw} is within the mainnet cap of ${MAINNET_SPENDING_CAP}`)
    : result('Spending limit', 'fail', `AGENT_SPENDING_LIMIT=${raw} is above the mainnet cap of ${MAINNET_SPENDING_CAP}`, `Lower AGENT_SPENDING_LIMIT to ${MAINNET_SPENDING_CAP} or less`);
}

export function checkApprovalThreshold(env: Env): MainnetCheck {
  const threshold = Number(env['APPROVAL_THRESHOLD']);
  const limit = Number(env['AGENT_SPENDING_LIMIT']);
  if (!env['APPROVAL_THRESHOLD'] || !Number.isFinite(threshold) || threshold <= 0) {
    return result('Approval threshold', 'fail', 'APPROVAL_THRESHOLD is not set (large payments would not wait for a human)', 'Set APPROVAL_THRESHOLD below AGENT_SPENDING_LIMIT');
  }
  if (Number.isFinite(limit) && threshold > limit) {
    return result('Approval threshold', 'fail', `APPROVAL_THRESHOLD ${threshold} is above the spending limit ${limit}, so it never triggers`, 'Set APPROVAL_THRESHOLD at or below AGENT_SPENDING_LIMIT');
  }
  return result('Approval threshold', 'pass', `APPROVAL_THRESHOLD=${env['APPROVAL_THRESHOLD']}`);
}

export function checkSigner(env: Env): MainnetCheck {
  const backend = env['SIGNER_BACKEND'] ?? 'local';
  return backend === 'local'
    ? result('Signer', 'warn', 'The signing key is read from the environment (SIGNER_BACKEND=local)', 'Use SIGNER_BACKEND=vault so the key is not on the host')
    : result('Signer', 'pass', `SIGNER_BACKEND=${backend}`);
}

export function checkHttpsRpc(env: Env): MainnetCheck {
  const bad = ['HORIZON_URL', 'SOROBAN_RPC_URL'].filter((k) => !(env[k] ?? '').startsWith('https://'));
  return bad.length === 0
    ? result('HTTPS RPC', 'pass', 'HORIZON_URL and SOROBAN_RPC_URL use https')
    : result('HTTPS RPC', 'fail', `${bad.join(' and ')} not set to an https:// URL`, 'Use https endpoints');
}

export function checkPolicy(env: Env): MainnetCheck {
  const account = env['AGENT_POLICY_ACCOUNT'] ?? '';
  if (!account) {
    return result('On-chain policy', 'warn', 'AGENT_POLICY_ACCOUNT is not set, so no on-chain guardrail backs the agent', 'Deploy the policy contract and set AGENT_POLICY_ACCOUNT');
  }
  return /^C[A-Z2-7]{55}$/.test(account)
    ? result('On-chain policy', 'pass', 'AGENT_POLICY_ACCOUNT is a contract address')
    : result('On-chain policy', 'fail', 'AGENT_POLICY_ACCOUNT is not a valid contract address (C...)', 'Fix AGENT_POLICY_ACCOUNT');
}

export function checkAlerts(env: Env): MainnetCheck {
  const configured = ['ALERT_WEBHOOK_URL', 'ALERT_SLACK_WEBHOOK_URL', 'ALERT_DISCORD_WEBHOOK_URL'].some((k) => env[k]);
  return configured
    ? result('Alerts', 'pass', 'An alert webhook is configured')
    : result('Alerts', 'fail', 'No alert webhook is configured', 'Set ALERT_WEBHOOK_URL, ALERT_SLACK_WEBHOOK_URL or ALERT_DISCORD_WEBHOOK_URL');
}

/** There is no backup setting in Nodal itself; this checks there is a database to back up. */
export function checkBackups(env: Env): MainnetCheck {
  return env['DATABASE_URL']
    ? result('Database', 'warn', 'DATABASE_URL is set. Nodal cannot verify that backups are enabled', 'Confirm automated backups on the database and test a restore')
    : result('Database', 'fail', 'No DATABASE_URL: results and approvals live in a local file with no backups', 'Set DATABASE_URL to a managed database with backups');
}

export function runMainnetChecks(env: Env): MainnetCheck[] {
  return [
    checkNetwork(env),
    checkApiToken(env),
    checkKillSwitch(env),
    checkSpendingLimit(env),
    checkApprovalThreshold(env),
    checkSigner(env),
    checkHttpsRpc(env),
    checkPolicy(env),
    checkAlerts(env),
    checkBackups(env),
  ];
}

/** Prints the report and returns the exit code: 1 if any check failed, else 0. */
export function reportMainnetChecks(checks: MainnetCheck[], log: (line: string) => void = console.log): number {
  const mark = { pass: 'PASS', warn: 'WARN', fail: 'FAIL' } as const;
  log('Nodal AI — mainnet readiness\n');
  for (const c of checks) {
    log(`[${mark[c.status]}] ${c.name}: ${c.detail}`);
    if (c.status !== 'pass' && c.fix) log(`       fix: ${c.fix}`);
  }
  const failed = checks.filter((c) => c.status === 'fail').length;
  const warned = checks.filter((c) => c.status === 'warn').length;
  log(`\n${failed} failed, ${warned} warning(s), ${checks.length - failed - warned} passed.`);
  return failed > 0 ? 1 : 0;
}
