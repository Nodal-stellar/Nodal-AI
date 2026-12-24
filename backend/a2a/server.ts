/**
 * backend/a2a/server.ts
 *
 * Seller side of A2A: an agent card generated from the configured skills, and a
 * JSON-RPC task endpoint that charges each skill's price through nodalPaywall.
 */

import { randomUUID } from 'crypto';
import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import { VALUE_MOVING_TASK_TYPES, type PayFiAgent, type TaskType } from '../agent';
import { config } from '../config';
import { ConfigError } from '../errors';
import { toCaip2 } from '../network';
import { createLogger } from '../utils/logger';
import { nodalPaywall } from '../x402/middleware';
import {
  A2A_VERSION,
  AGENT_CARD_PATH,
  LEGACY_AGENT_CARD_PATH,
  MessageSchema,
  PRICING_EXTENSION,
  RPC_ERRORS,
  type A2ATask,
  type AgentCard,
  type Message,
  type Part,
} from './types';

const log = createLogger('a2a');

const ENDPOINT = '/a2a';
const MAX_STORED_TASKS = 1_000;
const SKILL_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;

interface SkillBase {
  /** Lowercase slug callers name in `message.metadata.skillId`. */
  id: string;
  name: string;
  description: string;
  tags: string[];
  /** Decimal price per task, e.g. `"0.01"`. Omit for a free skill. */
  price?: string;
  /** Asset code to charge in. Defaults to X402_ASSET_CODE. */
  asset?: string;
}

/** A skill is either a function or a read-only Nodal task type. */
export type A2ASkill = SkillBase &
  (
    | { handler: (parts: Part[]) => Promise<unknown> }
    /** The message's first `data` part becomes the task payload. */
    | { taskType: TaskType }
  );

export interface A2AServerOptions {
  name: string;
  description: string;
  version: string;
  /** Origin other agents reach this server at, e.g. `https://agent.example`. */
  publicUrl: string;
  skills: A2ASkill[];
  /** Defaults to X402_FACILITATOR_URL. */
  facilitatorUrl?: string;
}

/** Build the agent card advertised for `options`. */
export function buildAgentCard(options: A2AServerOptions): AgentCard {
  const network = toCaip2(config.STELLAR_NETWORK);
  const prices = options.skills.flatMap(({ id, price, asset = config.X402_ASSET_CODE }) =>
    price === undefined ? [] : [{ skillId: id, price, asset, network }]
  );

  return {
    name: options.name,
    description: options.description,
    version: options.version,
    supportedInterfaces: [
      {
        url: new URL(ENDPOINT, options.publicUrl).toString(),
        protocolBinding: 'JSONRPC',
        protocolVersion: A2A_VERSION,
      },
    ],
    capabilities: {
      streaming: false,
      pushNotifications: false,
      extensions: [
        {
          uri: PRICING_EXTENSION,
          description: 'Paid skills answer HTTP 402 with x402 v2 payment requirements.',
          required: prices.length > 0,
          params: { prices },
        },
      ],
    },
    defaultInputModes: ['text/plain', 'application/json'],
    defaultOutputModes: ['text/plain', 'application/json'],
    skills: options.skills.map(({ id, name, description, tags }) => ({
      id,
      name,
      description,
      tags,
    })),
  };
}

async function runSkill(
  agent: Pick<PayFiAgent, 'run'>,
  skill: A2ASkill,
  parts: Part[]
): Promise<unknown> {
  if ('handler' in skill) return skill.handler(parts);

  const payload = parts.find((p) => p.data !== undefined)?.data ?? {};
  const result = await agent.run({ type: skill.taskType, payload });
  if (!result.success) throw new Error(result.error ?? 'Task failed');
  return result.data;
}

/**
 * Express router serving the agent card and the task endpoint. Mount it at the
 * root of `publicUrl`.
 *
 * @throws {ConfigError} for an invalid or duplicate skill id, or a skill that
 *   would let callers spend from this agent's account.
 */
export function createA2ARouter(agent: Pick<PayFiAgent, 'run'>, options: A2AServerOptions): Router {
  const skills = new Map<string, A2ASkill>();
  const paywalls = new Map<string, ReturnType<typeof nodalPaywall>>();
  const tasks = new Map<string, A2ATask>();

  for (const skill of options.skills) {
    if (!SKILL_ID.test(skill.id) || skills.has(skill.id)) {
      throw new ConfigError(`A2A: skill id "${skill.id}" is invalid or duplicated`);
    }
    if ('taskType' in skill && VALUE_MOVING_TASK_TYPES.has(skill.taskType)) {
      throw new ConfigError(`A2A: skill "${skill.id}" exposes value-moving "${skill.taskType}"`);
    }
    skills.set(skill.id, skill);
    if (skill.price !== undefined) {
      paywalls.set(
        skill.id,
        nodalPaywall({
          price: skill.price,
          description: skill.description,
          ...(skill.asset ? { asset: skill.asset } : {}),
          ...(options.facilitatorUrl ? { facilitatorUrl: options.facilitatorUrl } : {}),
        })
      );
    }
  }

  const rpcId = (req: Request): string | number | null => {
    const id = (req.body as { id?: unknown } | undefined)?.id;
    return typeof id === 'string' || typeof id === 'number' ? id : null;
  };
  const succeed = (req: Request, res: Response, result: unknown): void => {
    res.json({ jsonrpc: '2.0', id: rpcId(req), result });
  };
  const fail = (
    req: Request,
    res: Response,
    code: number,
    message: string,
    httpStatus = 200
  ): void => {
    res.status(httpStatus).json({ jsonrpc: '2.0', id: rpcId(req), error: { code, message } });
  };

  /** Answer free methods, and validate a task fully before its paywall charges. */
  const gate = (req: Request, res: Response, next: NextFunction): void => {
    const { method, params } = (req.body ?? {}) as {
      method?: unknown;
      params?: { id?: unknown; message?: unknown };
    };

    const version = req.get('A2A-Version');
    if (version !== undefined && version !== A2A_VERSION) {
      fail(req, res, RPC_ERRORS.versionNotSupported, `Only A2A ${A2A_VERSION} is supported`);
      return;
    }

    if (method === 'GetTask') {
      // Task ids are random UUIDs, so only the caller that was given one can read it.
      const task = typeof params?.id === 'string' ? tasks.get(params.id) : undefined;
      if (task) succeed(req, res, task);
      else fail(req, res, RPC_ERRORS.taskNotFound, 'Task not found');
      return;
    }
    if (method !== 'SendMessage') {
      fail(req, res, RPC_ERRORS.methodNotFound, 'Method not found');
      return;
    }

    const message = MessageSchema.safeParse(params?.message);
    if (!message.success) {
      fail(req, res, RPC_ERRORS.invalidParams, 'params.message is invalid');
      return;
    }
    // A2A has no field for choosing a skill, so it travels in the metadata.
    const requested = message.data.metadata?.skillId;
    const skill =
      requested === undefined && skills.size === 1
        ? options.skills[0]
        : skills.get(String(requested));
    if (!skill) {
      fail(req, res, RPC_ERRORS.invalidParams, 'message.metadata.skillId must name a skill');
      return;
    }

    res.locals.a2a = { skill, message: message.data };
    const paywall = paywalls.get(skill.id);
    if (paywall) paywall(req, res, next).catch(next);
    else next();
  };

  const execute = async (req: Request, res: Response): Promise<void> => {
    const { skill, message } = res.locals.a2a as { skill: A2ASkill; message: Message };
    let output: unknown;
    try {
      output = await runSkill(agent, skill, message.parts);
    } catch (err) {
      log.warn(
        { skillId: skill.id, error: err instanceof Error ? err.message : String(err) },
        'A2A task failed'
      );
      // The paywall settles only below HTTP 400, so a failed task is not charged.
      fail(req, res, RPC_ERRORS.internal, 'Task failed', 500);
      return;
    }

    const task: A2ATask = {
      id: randomUUID(),
      contextId: message.contextId ?? randomUUID(),
      status: { state: 'TASK_STATE_COMPLETED', timestamp: new Date().toISOString() },
      artifacts: [
        {
          artifactId: randomUUID(),
          parts: [typeof output === 'string' ? { text: output } : { data: output ?? null }],
        },
      ],
    };
    tasks.set(task.id, task);
    const [oldest] = tasks.keys();
    if (tasks.size > MAX_STORED_TASKS && oldest) tasks.delete(oldest);
    succeed(req, res, { task });
  };

  const card = buildAgentCard(options);
  const router = express.Router();
  router.get([AGENT_CARD_PATH, LEGACY_AGENT_CARD_PATH], (_req, res) => {
    res.set('Cache-Control', 'public, max-age=300').json(card);
  });
  router.post(ENDPOINT, express.json({ limit: '64kb' }), gate, (req, res, next) => {
    execute(req, res).catch(next);
  });
  router.use(ENDPOINT, (err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status = (err as { status?: unknown } | null)?.status;
    if (status === 400 || status === 413) {
      fail(req, res, RPC_ERRORS.parse, 'Request body is not acceptable JSON', status);
      return;
    }
    log.error({ error: String(err) }, 'A2A request failed');
    fail(req, res, RPC_ERRORS.internal, 'Internal error', 500);
  });
  return router;
}
