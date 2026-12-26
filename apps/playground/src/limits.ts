/** Fixed-window request counter, per client and across all clients. */
export class RateLimiter {
  private counts = new Map<string, number>();
  private total = 0;
  private windowEndsAt = 0;

  constructor(
    private readonly perClient: number,
    private readonly overall: number,
    private readonly windowMs: number
  ) {}

  /** Counts one request. Returns false when it is over either limit. */
  take(client: string, now = Date.now()): boolean {
    if (now >= this.windowEndsAt) {
      this.counts.clear();
      this.total = 0;
      this.windowEndsAt = now + this.windowMs;
    }
    const used = this.counts.get(client) ?? 0;
    if (used >= this.perClient || this.total >= this.overall) return false;
    this.counts.set(client, used + 1);
    this.total++;
    return true;
  }
}
