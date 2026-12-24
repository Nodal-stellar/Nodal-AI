import { describe, it, expect, beforeEach } from 'vitest';
import { SpendingTracker } from '../backend/spending_tracker';
import { MultiAgentTreasury } from '../backend/policy_account';
import { _resetKillSwitch } from '../backend/kill_switch';

describe('Multi-agent treasury (#1154)', () => {
  let tracker: SpendingTracker;
  let treasury: MultiAgentTreasury;

  beforeEach(() => {
    _resetKillSwitch();
    tracker = new SpendingTracker(86_400_000);
    tracker._resetForTests();
    tracker.clearAgentLimits();
    treasury = new MultiAgentTreasury('CTREASURYACCOUNTEXAMPLE', tracker);
    treasury.registerAgent({ agentId: 'support', name: 'Support Bot', limits: { XLM: '10' } });
    treasury.registerAgent({ agentId: 'research', name: 'Research Bot', limits: { XLM: '30' } });
  });

  it('allows two agents to spend from one treasury within separate limits', () => {
    const s1 = tracker.reserve('8', 'XLM', undefined, 'support');
    tracker.commit(s1);

    // Support exceeds its 10 XLM limit
    expect(() => tracker.reserve('5', 'XLM', undefined, 'support')).toThrow(
      /agent "support".*exceeds envelope limit 10/
    );

    // Research can still spend within its own 30 XLM limit
    const r1 = tracker.reserve('25', 'XLM', undefined, 'research');
    tracker.commit(r1);

    const dash = treasury.getDashboard();
    expect(dash.treasuryAccount).toBe('CTREASURYACCOUNTEXAMPLE');
    const support = dash.agents.find((a) => a.agentId === 'support');
    const research = dash.agents.find((a) => a.agentId === 'research');
    expect(support?.spent.XLM).toBe('8.0000000');
    expect(research?.spent.XLM).toBe('25.0000000');
  });

  it('pauses one agent without pausing others', () => {
    treasury.pauseAgent('support', 'Investigating anomaly');

    expect(treasury.isAgentPaused('support')).toBe(true);
    expect(treasury.isAgentPaused('research')).toBe(false);

    treasury.resumeAgent('support', 'All clear');
    expect(treasury.isAgentPaused('support')).toBe(false);
  });
});
