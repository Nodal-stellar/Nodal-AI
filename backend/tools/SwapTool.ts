/**
 * backend/tools/SwapTool.ts
 * Atomic DEX swap via strict-send path discovery and path payment submission.
 */

import { Asset } from '@stellar/stellar-sdk';
import { z } from 'zod';
import { config } from '../config';
import { ValidationError } from '../errors';
import { horizonServer, withRetry } from '../rpc_client';
import { withBackoffGuard } from '../network';
import { Signer } from '../signer';
import { PathPaymentTool } from './PathPaymentTool';
import { toStroops, tryToStroops, stroopsToString } from '../utils/amount';

const AssetSchema = z.object({
  code: z.string(),
  issuer: z.string().optional(),
});

export const SwapInputSchema = z.object({
  sellAsset: AssetSchema,
  buyAsset: AssetSchema,
  sellAmount: z
    .string()
    .regex(/^(?!0(\.0+)?$)\d+(\.\d{1,7})?$/, 'sellAmount must be a valid Stellar decimal')
    .refine((v) => {
      const s = tryToStroops(v);
      return s !== null && s > 0n;
    }, 'sellAmount must be greater than zero'),
  maxSlippagePct: z
    .number()
    .min(0, 'maxSlippagePct must be at least 0')
    .max(100, 'maxSlippagePct must be at most 100'),
});

export type SwapInput = z.infer<typeof SwapInputSchema>;

function toAsset(a: { code: string; issuer?: string | undefined }): Asset {
  if (a.code === 'XLM') return Asset.native();
  if (!a.issuer) {
    throw new ValidationError(`Asset issuer is required for non-native asset ${a.code}`);
  }
  return new Asset(a.code, a.issuer);
}

function pathAssetsFromRecord(
  path: Array<{ asset_code: string; asset_issuer?: string; asset_type: string }>
): Array<{ code: string; issuer?: string }> {
  return path.map((step) => {
    if (step.asset_type === 'native') {
      return { code: 'XLM' };
    }
    const asset: { code: string; issuer?: string } = { code: step.asset_code };
    if (step.asset_issuer) {
      asset.issuer = step.asset_issuer;
    }
    return asset;
  });
}

/** A route found by one liquidity source, with the amount it would deliver. */
export interface RouteQuote {
  source: string;
  /** Destination amount for the requested sell amount, as a Stellar decimal. */
  destAmount: string;
}

/**
 * A Soroban AMM or aggregator (Soroswap, Aquarius, ...). Nodal ships no
 * built-in quoter: each one needs that venue's API or contract details, which
 * an operator or integrator supplies. `quote` returns null when the venue has
 * no route; `execute` performs the swap and must honour `minDestAmount`.
 */
export interface AmmQuoter {
  name: string;
  quote(input: SwapInput): Promise<string | null>;
  execute(
    input: SwapInput,
    minDestAmount: string
  ): Promise<{ txHash: string; ledger: number }>;
}

export interface SwapComparison {
  routes: RouteQuote[];
  best: RouteQuote;
}

export class SwapTool {
  private pathPaymentTool: PathPaymentTool;

  constructor(
    signer?: Signer,
    private readonly ammQuoters: AmmQuoter[] = []
  ) {
    this.pathPaymentTool = new PathPaymentTool(signer);
  }

  get publicKey(): string {
    return this.pathPaymentTool.publicKey;
  }

  /** Classic (Horizon strict-send) best route, with the slippage guard applied. */
  private async classicRoute(input: SwapInput) {
    const sellAsset = toAsset(input.sellAsset);
    const buyAsset = toAsset(input.buyAsset);

    const response = await withBackoffGuard(() =>
      withRetry(
        () => horizonServer.strictSendPaths(sellAsset, input.sellAmount, [buyAsset]).call(),
        config.MAX_RETRIES,
        config.RETRY_DELAY_MS
      )
    );

    if (response.records.length === 0) return null;

    const stroopAmounts = response.records.map((record) => toStroops(record.destination_amount));
    let bestStroops = stroopAmounts[0]!;
    let worstStroops = stroopAmounts[0]!;
    for (const amt of stroopAmounts) {
      if (amt > bestStroops) bestStroops = amt;
      if (amt < worstStroops) worstStroops = amt;
    }

    if (bestStroops <= 0n) {
      throw new ValidationError('Swap path returned zero destination amount');
    }

    const deviationPct = Number(((bestStroops - worstStroops) * 10000n) / bestStroops) / 100;
    if (deviationPct > input.maxSlippagePct) {
      throw new ValidationError(
        `Slippage deviation ${deviationPct.toFixed(2)}% exceeds tolerance ${input.maxSlippagePct}%`
      );
    }

    const bestPath = response.records.reduce((currentBest, candidate) =>
      toStroops(candidate.destination_amount) > toStroops(currentBest.destination_amount)
        ? candidate
        : currentBest
    );
    return { bestPath, bestStroops };
  }

  /** Quotes from every AMM quoter. A quoter that fails or has no route is skipped. */
  private async ammRoutes(input: SwapInput): Promise<Array<{ quoter: AmmQuoter; stroops: bigint }>> {
    const settled = await Promise.all(
      this.ammQuoters.map(async (quoter) => {
        try {
          const amount = await quoter.quote(input);
          const stroops = amount ? tryToStroops(amount) : null;
          return stroops !== null && stroops > 0n ? { quoter, stroops } : null;
        } catch {
          return null;
        }
      })
    );
    return settled.filter((r): r is { quoter: AmmQuoter; stroops: bigint } => r !== null);
  }

  /**
   * Preview: every route's quote and the best one, without sending anything.
   * The spending check is on the sent amount (`sellAmount`), which is the same
   * whichever route wins, so comparing routes cannot change what is spent.
   */
  async preview(rawInput: unknown): Promise<SwapComparison> {
    const input = SwapInputSchema.parse(rawInput);
    const classic = await this.classicRoute(input);
    const amm = await this.ammRoutes(input);

    const routes: RouteQuote[] = [];
    if (classic) routes.push({ source: 'classic-dex', destAmount: stroopsToString(classic.bestStroops) });
    for (const r of amm) routes.push({ source: r.quoter.name, destAmount: stroopsToString(r.stroops) });
    if (routes.length === 0) throw new ValidationError('No swap path found for the requested assets');

    const best = routes.reduce((a, b) => (toStroops(b.destAmount) > toStroops(a.destAmount) ? b : a));
    return { routes, best };
  }

  async execute(rawInput: unknown): Promise<{ txHash: string; ledger: number }> {
    const input = SwapInputSchema.parse(rawInput);

    const classic = await this.classicRoute(input);
    const amm = await this.ammRoutes(input);

    // An AMM wins only when it delivers strictly more than the classic route.
    let bestAmm: { quoter: AmmQuoter; stroops: bigint } | undefined;
    for (const r of amm) if (!bestAmm || r.stroops > bestAmm.stroops) bestAmm = r;

    const slippageFactor = BigInt(Math.round((100 - input.maxSlippagePct) * 10_000));
    const minOf = (stroops: bigint): string => stroopsToString((stroops * slippageFactor) / 1_000_000n);

    if (bestAmm && (!classic || bestAmm.stroops > classic.bestStroops)) {
      return bestAmm.quoter.execute(input, minOf(bestAmm.stroops));
    }
    if (!classic) throw new ValidationError('No swap path found for the requested assets');

    return this.pathPaymentTool.execute({
      destination: this.publicKey,
      sendAsset: input.sellAsset,
      sendAmount: input.sellAmount,
      destAsset: input.buyAsset,
      destMinAmount: minOf(classic.bestStroops),
      path: pathAssetsFromRecord(classic.bestPath.path),
      allowSelfPayment: true,
    });
  }
}
