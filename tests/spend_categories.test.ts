import { describe, it, expect, beforeEach } from 'vitest';
import { SpendingTracker } from '../backend/spending_tracker';
import { PolicySchema } from '../backend/policy/schema';

describe('Spend categories and per-category budgets (#1149)', () => {
  let tracker: SpendingTracker;

  beforeEach(() => {
    tracker = new SpendingTracker(86_400_000);
    tracker._resetForTests();
    tracker.clearCategoryLimits();
  });

  it('blocks spend that exceeds a category budget while allowing other categories', () => {
    tracker.setCategoryLimit('data APIs', '20', 86_400_000);
    tracker.setCategoryLimit('contractors', '500', 7 * 86_400_000);

    const id1 = tracker.reserve('12', 'XLM', 'data APIs');
    tracker.commit(id1);

    expect(() => tracker.reserve('10', 'XLM', 'data APIs')).toThrow(
      /category "data APIs".*exceeds category limit 20/
    );

    // A different category with its own budget is unaffected.
    const id2 = tracker.reserve('50', 'XLM', 'contractors');
    tracker.commit(id2);

    const breakdown = tracker.categoryBreakdown();
    const dataApis = breakdown.find((c) => c.category === 'data APIs');
    const contractors = breakdown.find((c) => c.category === 'contractors');

    expect(dataApis?.spent).toBe('12.0000000');
    expect(dataApis?.limit).toBe('20');
    expect(dataApis?.percentUsed).toBeCloseTo(60, 1);
    expect(contractors?.spent).toBe('50.0000000');
    expect(contractors?.limit).toBe('500');
  });

  it('validates per-category budgets in PolicySchema', () => {
    const parsed = PolicySchema.parse({
      version: 1,
      limits: {
        global: '1000',
        categories: {
          'data APIs': { limit: '20', window_ms: 86_400_000 },
          contractors: { limit: '500', window_ms: 604_800_000 },
        },
      },
    });
    expect(parsed.limits?.categories?.['data APIs']?.limit).toBe('20');
    expect(parsed.limits?.categories?.contractors?.window_ms).toBe(604_800_000);
  });
});
