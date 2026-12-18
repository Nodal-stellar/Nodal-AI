/**
 * Escrow bot — polls a condition and, once it holds, releases a Soroban escrow
 * (contracts/escrow in the Nodal repo) by calling `release(arbiter)` as the
 * arbiter. The agent's key in .env must be the escrow's arbiter.
 *
 *   ESCROW_CONTRACT_ID=C… CONDITION_URL=https://… npm start
 */
import { Keypair, nativeToScVal } from '@stellar/stellar-sdk';
import { PayFiAgent } from 'nodal-ai';

const CONTRACT_ID = process.env.ESCROW_CONTRACT_ID ?? '';
const CONDITION_URL = process.env.CONDITION_URL ?? '';
const POLL_MS = Number(process.env.POLL_MS ?? 15_000);
const DRY_RUN = process.env.DRY_RUN !== 'false'; // simulate only until you opt in

if (!/^C[A-Z2-7]{55}$/.test(CONTRACT_ID)) throw new Error('Set ESCROW_CONTRACT_ID (a C… address)');
if (!CONDITION_URL) throw new Error('Set CONDITION_URL — released when it returns {"release": true}');

if (!process.env.AGENT_SECRET_KEY) throw new Error('Set AGENT_SECRET_KEY (the escrow arbiter) in .env');
const arbiter = Keypair.fromSecret(process.env.AGENT_SECRET_KEY).publicKey();
const agent = new PayFiAgent();

async function conditionMet(): Promise<boolean> {
  const res = await fetch(CONDITION_URL, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return false;
  const body = (await res.json()) as { release?: unknown };
  return body.release === true;
}

async function release(): Promise<boolean> {
  // simulateOnly is accepted by SorobanInvokeTool's schema.
  const payload = {
    contractId: CONTRACT_ID,
    method: 'release',
    args: [nativeToScVal(arbiter, { type: 'address' })],
    simulateOnly: DRY_RUN,
  };
  const result = await agent.run({ type: 'soroban_invoke', payload });
  if (!result.success) {
    console.error('release failed:', result.error);
    return false;
  }
  console.log(DRY_RUN ? 'Simulated release OK (set DRY_RUN=false to submit)' : `Released: ${result.explorerUrl ?? JSON.stringify(result.data)}`);
  return true;
}

async function loop(): Promise<void> {
  console.log(`Watching ${CONDITION_URL} every ${POLL_MS / 1000}s for escrow ${CONTRACT_ID}`);
  for (;;) {
    try {
      if ((await conditionMet()) && (await release())) return;
    } catch (err) {
      console.error('poll error:', err instanceof Error ? err.message : err);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

void loop();
