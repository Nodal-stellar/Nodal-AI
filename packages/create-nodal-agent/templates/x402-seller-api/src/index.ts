/**
 * x402 seller — an HTTP API that answers 402 with a payment challenge and
 * serves the resource once a matching on-chain payment is proven.
 * The payment must carry memo = sha256(nonce)[0:28], as Nodal agents send.
 */
import { createHash, randomUUID } from 'node:crypto';
import http from 'node:http';
import { Horizon, Keypair } from '@stellar/stellar-sdk';

const PORT = Number(process.env.PORT ?? 4021);
const PRICE = process.env.PRICE ?? '0.1';
const ASSET_CODE = process.env.ASSET_CODE ?? 'XLM';
const ASSET_ISSUER = process.env.ASSET_ISSUER ?? '';
const NETWORK = process.env.STELLAR_NETWORK ?? 'testnet';
const CAIP2 = NETWORK === 'mainnet' ? 'stellar:pubnet' : `stellar:${NETWORK}`;
const PAY_TO =
  process.env.PAY_TO ||
  (process.env.AGENT_SECRET_KEY ? Keypair.fromSecret(process.env.AGENT_SECRET_KEY).publicKey() : '');
if (!PAY_TO) throw new Error('Set PAY_TO (or AGENT_SECRET_KEY) to the account that receives payments');

const horizon = new Horizon.Server(process.env.HORIZON_URL ?? 'https://horizon-testnet.stellar.org');
const open = new Map<string, number>(); // nonce → expiry (ms)
const spent = new Set<string>();

const memoFor = (nonce: string) => createHash('sha256').update(nonce).digest('hex').slice(0, 28);
const stroops = (a: string) => {
  const [w = '0', f = ''] = a.split('.');
  return BigInt(w) * 10_000_000n + BigInt(f.padEnd(7, '0').slice(0, 7));
};

async function verify(txHash: string, nonce: string, payer: string): Promise<string | null> {
  const tx = await horizon.transactions().transaction(txHash).call();
  if (!tx.successful) return 'transaction failed';
  if (tx.memo_type !== 'text' || tx.memo !== memoFor(nonce)) return 'memo does not match nonce';
  const ops = await horizon.operations().forTransaction(txHash).call();
  const ok = ops.records.some((r) => {
    if (r.type !== 'payment') return false;
    const p = r as Horizon.ServerApi.PaymentOperationRecord;
    const assetOk =
      ASSET_CODE === 'XLM'
        ? p.asset_type === 'native'
        : p.asset_code === ASSET_CODE && p.asset_issuer === ASSET_ISSUER;
    return p.to === PAY_TO && p.from === payer && assetOk && stroops(p.amount) >= stroops(PRICE);
  });
  return ok ? null : 'no matching payment';
}

function send(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
    if (url.pathname !== '/premium') return send(res, 404, { error: 'not found' });

    const header = req.headers['x-payment'];
    if (typeof header !== 'string') {
      const nonce = randomUUID();
      const expiresAt = Date.now() + 5 * 60_000;
      open.set(nonce, expiresAt);
      return send(res, 402, {
        x402: {
          resource: url.href,
          amount: PRICE,
          assetCode: ASSET_CODE,
          assetIssuer: ASSET_ISSUER,
          payTo: PAY_TO,
          nonce,
          expiresAt: new Date(expiresAt).toISOString(),
          network: CAIP2,
        },
      });
    }

    try {
      const proof = JSON.parse(Buffer.from(header, 'base64').toString('utf8')) as {
        txHash?: string;
        nonce?: string;
        payer?: string;
      };
      const { txHash, nonce, payer } = proof;
      const expiry = nonce ? open.get(nonce) : undefined;
      if (!txHash || !nonce || !payer || !expiry || expiry < Date.now() || spent.has(nonce)) {
        return send(res, 402, { error: 'unknown, expired or reused payment proof' });
      }
      spent.add(nonce); // claim before the async check so replays cannot race
      const problem = await verify(txHash, nonce, payer);
      if (problem) {
        spent.delete(nonce);
        return send(res, 402, { error: `payment rejected: ${problem}` });
      }
      open.delete(nonce);
      return send(res, 200, { data: 'premium content', paidWith: txHash });
    } catch (err) {
      return send(res, 400, { error: `bad payment proof: ${String(err)}` });
    }
  })
  .listen(PORT, () => {
    console.log(`x402 seller on http://localhost:${PORT}/premium — ${PRICE} ${ASSET_CODE} to ${PAY_TO}`);
  });
