/**
 * backend/cli/demo.ts — `npm run demo`
 *
 * Self-contained testnet walkthrough. Needs nothing but Node and network access:
 *   1. creates throwaway issuer / seller / buyer accounts and funds them via Friendbot
 *   2. issues a demo USDC asset and adds trustlines in one transaction
 *   3. starts a local paywalled API that answers 402 with an x402 challenge
 *   4. runs an agent that discovers the API, checks the price against its
 *      budget (approval), pays on-chain, and retries with the payment proof
 *
 * Every on-chain step prints a block-explorer link. Deliberately does not
 * import backend/config (which validates a full agent .env) so it runs on a
 * clean checkout; the challenge format and memo binding match X402PaymentTool.
 */

import { createHash, randomUUID } from 'crypto';
import http from 'http';
import type { AddressInfo } from 'net';
import {
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Memo,
  Networks,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import { explorerAccountUrl, explorerTxUrl } from '../explorer';

// ─── Settings ─────────────────────────────────────────────────────────────────

const NETWORK = 'testnet';
const CAIP2 = 'stellar:testnet';
const HORIZON_URL = process.env.DEMO_HORIZON_URL ?? 'https://horizon-testnet.stellar.org';
const FRIENDBOT_URL = process.env.DEMO_FRIENDBOT_URL ?? 'https://friendbot.stellar.org';
const ASSET_CODE = 'USDC';
const PRICE = '0.5000000';
const BUYER_FUNDING = '100';
const AGENT_BUDGET = 2; // the agent auto-approves anything up to this many USDC
const CHALLENGE_TTL_MS = 5 * 60_000;
const TX_TIMEOUT_S = 60;

// ─── x402 challenge / proof ───────────────────────────────────────────────────

export interface DemoChallenge {
  resource: string;
  amount: string;
  assetCode: string;
  assetIssuer: string;
  payTo: string;
  nonce: string;
  expiresAt: string;
  network: string;
}

export interface DemoProof {
  protocol: 'x402';
  network: string;
  txHash: string;
  nonce: string;
  payer: string;
}

/** Transaction memo that binds a payment to a challenge: SHA-256(nonce)[0:28 hex]. */
export function memoForNonce(nonce: string): string {
  return createHash('sha256').update(nonce).digest('hex').slice(0, 28);
}

export function encodeProof(proof: DemoProof): string {
  return Buffer.from(JSON.stringify(proof), 'utf8').toString('base64');
}

export function decodeProof(header: string): DemoProof | null {
  try {
    const p = JSON.parse(Buffer.from(header, 'base64').toString('utf8')) as Partial<DemoProof>;
    if (
      p.protocol === 'x402' &&
      typeof p.network === 'string' &&
      typeof p.txHash === 'string' &&
      /^[0-9a-f]{64}$/i.test(p.txHash) &&
      typeof p.nonce === 'string' &&
      typeof p.payer === 'string'
    ) {
      return p as DemoProof;
    }
  } catch {
    // fall through
  }
  return null;
}

/** Amounts as 7-decimal stroop integers, so "0.5" and "0.5000000" compare equal. */
export function toStroops(amount: string): bigint {
  const m = /^(\d+)(?:\.(\d{1,7}))?$/.exec(amount);
  if (!m) throw new Error(`Invalid amount: ${amount}`);
  return BigInt(m[1]!) * 10_000_000n + BigInt((m[2] ?? '').padEnd(7, '0'));
}

export interface ObservedPayment {
  successful: boolean;
  memo: string | undefined;
  from: string;
  to: string;
  assetCode: string | undefined;
  assetIssuer: string | undefined;
  amount: string;
}

/** Why a payment does not satisfy a challenge, or `null` when it does. */
export function verifyPayment(
  challenge: DemoChallenge,
  proof: DemoProof,
  payment: ObservedPayment | null
): string | null {
  if (proof.nonce !== challenge.nonce) return 'nonce mismatch';
  if (proof.network !== challenge.network) return 'network mismatch';
  if (Date.parse(challenge.expiresAt) < Date.now()) return 'challenge expired';
  if (!payment) return 'no payment operation in transaction';
  if (!payment.successful) return 'transaction failed';
  if (payment.memo !== memoForNonce(challenge.nonce)) return 'memo does not match nonce';
  if (payment.to !== challenge.payTo) return 'wrong destination';
  if (payment.from !== proof.payer) return 'payer mismatch';
  if (payment.assetCode !== challenge.assetCode || payment.assetIssuer !== challenge.assetIssuer) {
    return 'wrong asset';
  }
  if (toStroops(payment.amount) < toStroops(challenge.amount)) return 'amount too low';
  return null;
}

// ─── Output ───────────────────────────────────────────────────────────────────

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: number) => (s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = paint(1);
const dim = paint(2);
const green = paint(32);
const cyan = paint(36);

const started = Date.now();
let stepNo = 0;
function step(title: string): void {
  stepNo += 1;
  const t = ((Date.now() - started) / 1000).toFixed(1).padStart(5);
  console.log(`\n${dim(`[${t}s]`)} ${bold(`${stepNo}. ${title}`)}`);
}
function detail(label: string, value: string): void {
  console.log(`   ${label.padEnd(10)} ${value}`);
}
function txLink(hash: string): void {
  detail('tx', cyan(explorerTxUrl(NETWORK, hash) ?? hash));
}
function accountLink(label: string, address: string): void {
  detail(label, cyan(explorerAccountUrl(NETWORK, address) ?? address));
}

// ─── Chain helpers ────────────────────────────────────────────────────────────

const horizon = new Horizon.Server(HORIZON_URL);

async function friendbot(publicKey: string): Promise<void> {
  const res = await fetch(`${FRIENDBOT_URL}?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) {
    throw new Error(`Friendbot failed for ${publicKey}: ${res.status} ${await res.text()}`);
  }
}

async function fetchPayment(txHash: string): Promise<ObservedPayment | null> {
  const tx = await horizon.transactions().transaction(txHash).call();
  const ops = await horizon.operations().forTransaction(txHash).call();
  const op = ops.records.find((r) => r.type === 'payment') as
    | Horizon.ServerApi.PaymentOperationRecord
    | undefined;
  if (!op) return null;
  return {
    successful: tx.successful,
    memo: tx.memo_type === 'text' ? tx.memo : undefined,
    from: op.from,
    to: op.to,
    assetCode: op.asset_code,
    assetIssuer: op.asset_issuer,
    amount: op.amount,
  };
}

// ─── Paywalled API ────────────────────────────────────────────────────────────

interface PaywallServer {
  url: string;
  close: () => Promise<void>;
}

function startPaywall(seller: string, asset: Asset): Promise<PaywallServer> {
  const open = new Map<string, DemoChallenge>();
  const spent = new Set<string>();

  const send = (res: http.ServerResponse, status: number, body: unknown): void => {
    const payload = JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
    });
    res.end(payload);
  };

  const server = http.createServer((req, res) => {
    const base = `http://${req.headers.host ?? 'localhost'}`;
    const path = new URL(req.url ?? '/', base).pathname;

    // Discovery: what can be bought here, and for how much.
    if (req.method === 'GET' && path === '/.well-known/x402') {
      send(res, 200, {
        resources: [
          {
            path: '/premium/forecast',
            description: 'Premium market forecast',
            price: { amount: PRICE, assetCode: asset.getCode(), assetIssuer: asset.getIssuer() },
            network: CAIP2,
          },
        ],
      });
      return;
    }

    if (req.method === 'GET' && path === '/premium/forecast') {
      const header = req.headers['x-payment'];
      if (typeof header !== 'string') {
        const challenge: DemoChallenge = {
          resource: `${base}${path}`,
          amount: PRICE,
          assetCode: asset.getCode(),
          assetIssuer: asset.getIssuer(),
          payTo: seller,
          nonce: randomUUID(),
          expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS).toISOString(),
          network: CAIP2,
        };
        open.set(challenge.nonce, challenge);
        send(res, 402, { x402: challenge });
        return;
      }

      const proof = decodeProof(header);
      const challenge = proof ? open.get(proof.nonce) : undefined;
      if (!proof || !challenge || spent.has(proof.nonce)) {
        send(res, 402, { error: 'unknown, malformed or reused payment proof' });
        return;
      }
      // Claim the nonce before the async lookup so a concurrent replay can't race it.
      spent.add(proof.nonce);
      fetchPayment(proof.txHash)
        .then((payment) => {
          const problem = verifyPayment(challenge, proof, payment);
          if (problem) {
            spent.delete(proof.nonce);
            send(res, 402, { error: `payment rejected: ${problem}` });
            return;
          }
          open.delete(proof.nonce);
          send(res, 200, {
            forecast: 'XLM/USDC: sunny with a chance of sub-second settlement ☀️',
            paidWith: proof.txHash,
          });
        })
        .catch((err: unknown) => {
          spent.delete(proof.nonce);
          send(res, 502, { error: `could not verify payment: ${String(err)}` });
        });
      return;
    }

    send(res, 404, { error: 'not found' });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}

// ─── Agent ────────────────────────────────────────────────────────────────────

async function runAgent(apiUrl: string, buyer: Keypair): Promise<void> {
  step('Agent discovers paid resources');
  const discovery = (await (await fetch(`${apiUrl}/.well-known/x402`)).json()) as {
    resources: Array<{ path: string; description: string; price: { amount: string } }>;
  };
  const target = discovery.resources[0];
  if (!target) throw new Error('No paid resources advertised');
  detail('found', `${target.description} at ${target.path} for ${target.price.amount} USDC`);

  step('Agent requests the resource and gets 402 Payment Required');
  const first = await fetch(`${apiUrl}${target.path}`);
  if (first.status !== 402) throw new Error(`Expected 402, got ${first.status}`);
  const { x402: challenge } = (await first.json()) as { x402: DemoChallenge };
  detail('pay to', challenge.payTo);
  detail('amount', `${challenge.amount} ${challenge.assetCode}`);
  detail('nonce', challenge.nonce);

  step('Agent approves the payment against its policy');
  const amount = Number(challenge.amount);
  const checks: Array<[string, boolean]> = [
    [`network is ${CAIP2}`, challenge.network === CAIP2],
    [`asset is ${ASSET_CODE}`, challenge.assetCode === ASSET_CODE],
    [`${challenge.amount} ≤ budget ${AGENT_BUDGET}`, amount > 0 && amount <= AGENT_BUDGET],
    ['challenge not expired', Date.parse(challenge.expiresAt) > Date.now()],
  ];
  for (const [label, ok] of checks) detail(ok ? green('✓') : '✗', label);
  if (checks.some(([, ok]) => !ok)) throw new Error('Policy rejected the payment');

  step('Agent pays on-chain');
  const account = await horizon.loadAccount(buyer.publicKey());
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(
      Operation.payment({
        destination: challenge.payTo,
        asset: new Asset(challenge.assetCode, challenge.assetIssuer),
        amount: challenge.amount,
      })
    )
    .addMemo(Memo.text(memoForNonce(challenge.nonce)))
    .setTimeout(TX_TIMEOUT_S)
    .build();
  tx.sign(buyer);
  const paid = await horizon.submitTransaction(tx);
  txLink(paid.hash);

  step('Agent retries with the payment proof');
  const proof: DemoProof = {
    protocol: 'x402',
    network: challenge.network,
    txHash: paid.hash,
    nonce: challenge.nonce,
    payer: buyer.publicKey(),
  };
  const second = await fetch(`${apiUrl}${target.path}`, {
    headers: { 'X-Payment': encodeProof(proof) },
  });
  const body = (await second.json()) as Record<string, unknown>;
  if (second.status !== 200) throw new Error(`Paid request failed: ${JSON.stringify(body)}`);
  detail('status', green('200 OK'));
  detail('response', String(body.forecast));
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log(bold('Nodal demo — x402 payment on Stellar testnet'));
  console.log(dim('Throwaway accounts only. Nothing here touches mainnet.'));

  step('Create throwaway accounts and fund them via Friendbot');
  const issuer = Keypair.random();
  const seller = Keypair.random();
  const buyer = Keypair.random();
  await Promise.all([issuer, seller, buyer].map((k) => friendbot(k.publicKey())));
  accountLink('issuer', issuer.publicKey());
  accountLink('seller', seller.publicKey());
  accountLink('buyer', buyer.publicKey());

  step(`Issue demo ${ASSET_CODE} and add trustlines`);
  const usdc = new Asset(ASSET_CODE, issuer.publicKey());
  const issuerAccount = await horizon.loadAccount(issuer.publicKey());
  // One transaction, three signers: both trustlines plus the buyer's funding.
  const setup = new TransactionBuilder(issuerAccount, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.changeTrust({ asset: usdc, source: buyer.publicKey() }))
    .addOperation(Operation.changeTrust({ asset: usdc, source: seller.publicKey() }))
    .addOperation(
      Operation.payment({ destination: buyer.publicKey(), asset: usdc, amount: BUYER_FUNDING })
    )
    .setTimeout(TX_TIMEOUT_S)
    .build();
  setup.sign(issuer, buyer, seller);
  const setupResult = await horizon.submitTransaction(setup);
  detail('funded', `buyer holds ${BUYER_FUNDING} ${ASSET_CODE}`);
  txLink(setupResult.hash);

  step('Start a local paywalled API');
  const api = await startPaywall(seller.publicKey(), usdc);
  detail('listening', api.url);

  try {
    await runAgent(api.url, buyer);
  } finally {
    await api.close();
  }

  const secs = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`\n${green(bold(`✔ Done in ${secs}s`))} — the payment is on-chain; follow the links above.`);
  console.log(dim('\nFunded testnet key for your own agent (put it in .env as AGENT_SECRET_KEY):'));
  console.log(dim(`   ${buyer.secret()}`));
}

if (require.main === module) {
  main().catch((err: unknown) => {
    const e = err as { response?: { data?: { extras?: { result_codes?: unknown } } } };
    const codes = e.response?.data?.extras?.result_codes;
    console.error(`\n✗ Demo failed: ${err instanceof Error ? err.message : String(err)}`);
    if (codes) console.error(`  Horizon result codes: ${JSON.stringify(codes)}`);
    process.exit(1);
  });
}
