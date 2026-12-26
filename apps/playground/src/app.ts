import { randomUUID } from 'crypto';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { RateLimiter } from './limits';
import { createPlan, GoalError, type LlmConfig, type Plan } from './planner';
import type { Testnet, Wallet } from './testnet';

const HOUR_MS = 3_600_000;
const SESSION_TTL_MS = HOUR_MS / 2;
const MAX_SESSIONS = 500;
const MAX_GOAL_LENGTH = 300;
const EXPLORER = 'https://stellar.expert/explorer/testnet';

interface Session {
  wallet: Wallet;
  expiresAt: number;
  /** Awaiting approval. Removed when approved, so it can run only once. */
  plan?: Plan & { id: string };
}

export interface PlaygroundOptions {
  testnet: Testnet;
  llm?: LlmConfig;
  /** Reverse proxies in front of the app, so clients are told apart by IP. */
  trustProxyHops?: number;
}

export function createApp({ testnet, llm, trustProxyHops = 0 }: PlaygroundOptions) {
  const sessions = new Map<string, Session>();
  const limits = {
    session: new RateLimiter(5, 200, HOUR_MS),
    plan: new RateLimiter(30, 1_000, HOUR_MS),
    approve: new RateLimiter(15, 500, HOUR_MS),
  };

  const limited =
    (limiter: RateLimiter) =>
    (req: Request, res: Response, next: NextFunction): void => {
      if (limiter.take(req.ip ?? 'unknown')) next();
      else res.status(429).json({ error: 'Too many requests. Please try again later.' });
    };

  const requireSession = (req: Request, res: Response, next: NextFunction): void => {
    const session = sessions.get(req.get('X-Session') ?? '');
    if (session && session.expiresAt > Date.now()) {
      res.locals.session = session;
      next();
    } else {
      res.status(401).json({ error: 'Your session has expired. Reload to start again.' });
    }
  };

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxyHops);
  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy':
        "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    next();
  });
  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.use(express.json({ limit: '2kb' }));

  app.get('/healthz', (_req, res) => {
    res.json({ ok: true, network: 'testnet' });
  });

  app.post('/api/session', limited(limits.session), async (_req, res) => {
    for (const [id, s] of sessions) if (s.expiresAt <= Date.now()) sessions.delete(id);
    if (sessions.size >= MAX_SESSIONS) {
      res.status(503).json({ error: 'The playground is full. Please try again later.' });
      return;
    }
    const wallet = await testnet.createWallet();
    const id = randomUUID();
    sessions.set(id, { wallet, expiresAt: Date.now() + SESSION_TTL_MS });
    res.json({
      session: id,
      agent: wallet.agent.publicKey(),
      friend: wallet.friend.publicKey(),
    });
  });

  app.post('/api/plan', requireSession, limited(limits.plan), async (req, res) => {
    const goal: unknown = (req.body as { goal?: unknown } | undefined)?.goal;
    if (typeof goal !== 'string' || !goal.trim() || goal.length > MAX_GOAL_LENGTH) {
      throw new GoalError(`Enter a goal of up to ${MAX_GOAL_LENGTH} characters.`);
    }
    const session = res.locals.session as Session;
    session.plan = { id: randomUUID(), ...(await createPlan(goal, llm)) };
    res.json(session.plan);
  });

  app.post('/api/approve', requireSession, limited(limits.approve), async (req, res) => {
    const session = res.locals.session as Session;
    const { plan } = session;
    // Only the plan held here runs. The browser sends its id, never its contents.
    if (!plan || plan.id !== (req.body as { planId?: unknown } | undefined)?.planId) {
      res.status(409).json({ error: 'That plan is no longer current. Plan again.' });
      return;
    }
    delete session.plan;
    const hash = await testnet.pay(session.wallet, plan.steps);
    res.json({ hash, explorerUrl: `${EXPLORER}/tx/${hash}` });
  });

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (err instanceof GoalError) {
      res.status(400).json({ error: err.message });
      return;
    }
    const status = (err as { status?: unknown } | null)?.status;
    if (status === 400 || status === 413) {
      res.status(status).json({ error: 'Invalid request.' });
      return;
    }
    console.error('Request failed:', err instanceof Error ? err.message : err);
    res.status(502).json({ error: 'Stellar testnet did not respond as expected. Try again.' });
  });

  return app;
}
