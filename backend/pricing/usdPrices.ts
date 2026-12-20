/**
 * backend/pricing/usdPrices.ts
 *
 * USD prices for assets (#1158): the Reflector oracle on Soroban first, then a
 * Stellar DEX quote, each with a staleness check. A price that is too old is
 * never used; callers must treat "no fresh price" as "do not pay".
 *
 * Settings (environment):
 *   REFLECTOR_CONTRACT_ID    the Reflector oracle contract to read (required for the oracle source)
 *   USD_REFERENCE_ASSET      "CODE:ISSUER" of a USD stable asset used for DEX quotes (optional fallback)
 *   USD_PRICE_MAX_AGE_MS     how old a price may be (default 900000, 15 minutes)
 */

import { Address, Asset, BASE_FEE, Contract, TransactionBuilder, scValToNative, xdr } from '@stellar/stellar-sdk';
import { config } from '../config';
import { horizonServer, loadAccount, resolveNetworkPassphrase, simulateSorobanTx } from '../rpc_client';

export interface PricePoint {
  /** USD value of one whole unit of the asset. */
  usdPerUnit: number;
  /** When the price was observed. */
  observedAt: Date;
  source: string;
}

export interface PriceSource {
  readonly name: string;
  /** Price for an asset key ("XLM" or "CODE:ISSUER"), or null when this source has none. */
  price(assetKey: string): Promise<PricePoint | null>;
}

function env(name: string): string | undefined {
  // eslint-disable-next-line no-restricted-properties
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

export function maxPriceAgeMs(): number {
  const n = Number(env('USD_PRICE_MAX_AGE_MS'));
  return Number.isFinite(n) && n > 0 ? n : 15 * 60 * 1000;
}

function toAsset(assetKey: string): Asset {
  if (assetKey === 'XLM') return Asset.native();
  const [code, issuer] = assetKey.split(':');
  return new Asset(code!, issuer!);
}

/** Reads `lastprice(asset)` and `decimals()` from a Reflector oracle contract. */
export class ReflectorPriceSource implements PriceSource {
  readonly name = 'reflector';
  private decimals: number | null = null;

  constructor(private readonly contractId: string | undefined = env('REFLECTOR_CONTRACT_ID')) {}

  private async call(method: string, args: xdr.ScVal[]): Promise<unknown> {
    const account = await loadAccount(config.AGENT_PUBLIC_KEY);
    const tx = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: resolveNetworkPassphrase(config.STELLAR_NETWORK),
    })
      .addOperation(new Contract(this.contractId!).call(method, ...args))
      .setTimeout(30)
      .build();
    const sim = (await simulateSorobanTx(tx)) as { result?: { retval?: xdr.ScVal } };
    const retval = sim.result?.retval;
    return retval === undefined ? undefined : scValToNative(retval);
  }

  /** Reflector identifies an asset as `Stellar(contract address)` or `Other(symbol)`. */
  private candidates(assetKey: string): xdr.ScVal[] {
    const asset = toAsset(assetKey);
    const stellar = xdr.ScVal.scvVec([
      xdr.ScVal.scvSymbol('Stellar'),
      new Address(asset.contractId(resolveNetworkPassphrase(config.STELLAR_NETWORK))).toScVal(),
    ]);
    if (assetKey !== 'XLM') return [stellar];
    return [xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Other'), xdr.ScVal.scvSymbol('XLM')]), stellar];
  }

  async price(assetKey: string): Promise<PricePoint | null> {
    if (!this.contractId) return null;
    try {
      if (this.decimals === null) this.decimals = Number(await this.call('decimals', []));
      for (const candidate of this.candidates(assetKey)) {
        const data = (await this.call('lastprice', [candidate])) as { price?: bigint; timestamp?: bigint } | null | undefined;
        if (data && typeof data.price === 'bigint' && typeof data.timestamp === 'bigint') {
          return {
            usdPerUnit: Number(data.price) / 10 ** this.decimals,
            observedAt: new Date(Number(data.timestamp) * 1000), // Reflector timestamps are seconds
            source: this.name,
          };
        }
      }
    } catch {
      // An unreachable oracle is "no price", which callers treat as fail-closed.
    }
    return null;
  }
}

/** Quotes 1 unit of the asset in the configured USD reference asset through the DEX. */
export class DexPriceSource implements PriceSource {
  readonly name = 'dex';

  constructor(private readonly reference: string | undefined = env('USD_REFERENCE_ASSET')) {}

  async price(assetKey: string): Promise<PricePoint | null> {
    if (!this.reference || assetKey === this.reference) {
      return this.reference ? { usdPerUnit: 1, observedAt: new Date(), source: this.name } : null;
    }
    try {
      const paths = await horizonServer.strictSendPaths(toAsset(assetKey), '1', [toAsset(this.reference)]).call();
      const best = paths.records[0] as { destination_amount?: string } | undefined;
      const usd = best?.destination_amount ? Number(best.destination_amount) : NaN;
      return Number.isFinite(usd) && usd > 0 ? { usdPerUnit: usd, observedAt: new Date(), source: this.name } : null;
    } catch {
      return null;
    }
  }
}

export type UsdPriceResult =
  | { ok: true; point: PricePoint }
  | { ok: false; reason: 'none' | 'stale'; detail: string };

/** First source with a price younger than `maxAgeMs`. */
export async function freshUsdPrice(
  assetKey: string,
  sources: readonly PriceSource[],
  maxAgeMs: number = maxPriceAgeMs(),
  now: Date = new Date()
): Promise<UsdPriceResult> {
  let staleDetail: string | null = null;
  for (const source of sources) {
    const point = await source.price(assetKey);
    if (!point) continue;
    const ageMs = now.getTime() - point.observedAt.getTime();
    if (ageMs <= maxAgeMs) return { ok: true, point };
    staleDetail = `${source.name} price for ${assetKey} is ${Math.round(ageMs / 60000)} min old (limit ${Math.round(maxAgeMs / 60000)})`;
  }
  return staleDetail
    ? { ok: false, reason: 'stale', detail: staleDetail }
    : { ok: false, reason: 'none', detail: `no price available for ${assetKey}` };
}
