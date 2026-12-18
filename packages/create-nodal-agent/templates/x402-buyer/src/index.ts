/**
 * x402 buyer — fetch a URL; if it answers 402 Payment Required, let the Nodal
 * agent pay the challenge (spending limits and approvals apply) and retry.
 *
 *   npm start -- https://api.example.com/paid-resource
 */
import { PayFiAgent } from 'nodal-ai';

const MAX_PRICE = Number(process.env.MAX_PRICE ?? '1'); // refuse anything pricier

interface Challenge {
  amount: string;
  assetCode?: string;
  payTo: string;
  nonce: string;
  network?: string;
}

function readChallenge(body: unknown): Challenge {
  const raw = (body as { x402?: unknown })?.x402 ?? body;
  const c = raw as Partial<Challenge>;
  if (!c || typeof c.amount !== 'string' || typeof c.payTo !== 'string' || typeof c.nonce !== 'string') {
    throw new Error('402 response did not contain an x402 challenge');
  }
  return c as Challenge;
}

async function main(): Promise<void> {
  const url = process.argv[2] ?? process.env.RESOURCE_URL;
  if (!url) throw new Error('Usage: npm start -- <url>  (or set RESOURCE_URL)');

  const first = await fetch(url);
  if (first.status !== 402) {
    console.log(`${first.status}:`, await first.text());
    return;
  }

  const challenge = readChallenge(await first.json());
  console.log(`402 — ${challenge.amount} ${challenge.assetCode ?? ''} to ${challenge.payTo}`);
  if (!(Number(challenge.amount) > 0 && Number(challenge.amount) <= MAX_PRICE)) {
    throw new Error(`Price ${challenge.amount} exceeds MAX_PRICE ${MAX_PRICE}`);
  }

  const agent = new PayFiAgent();
  const result = await agent.run({ type: 'x402_respond', payload: { challenge } });
  if (!result.success) throw new Error(result.error ?? 'payment failed');
  const paid = result.data as { txHash: string; nonce: string; payer: string };
  console.log('Paid:', result.explorerUrl ?? paid.txHash);

  const proof = Buffer.from(
    JSON.stringify({ protocol: 'x402', network: challenge.network, ...paid })
  ).toString('base64');
  const second = await fetch(url, { headers: { 'X-Payment': proof } });
  console.log(`${second.status}:`, await second.text());
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
