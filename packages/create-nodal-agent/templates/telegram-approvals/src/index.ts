/**
 * Telegram approvals — forwards a running Nodal agent's pending approvals to a
 * Telegram chat with Approve / Deny buttons, and posts the decision back.
 * Only the chat in TELEGRAM_CHAT_ID can decide.
 */
const AGENT_URL = (process.env.AGENT_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const ADMIN_TOKEN = process.env.ADMIN_API_TOKEN ?? '';
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? '';
const CHAT_ID = process.env.TELEGRAM_CHAT_ID ?? '';
const POLL_MS = Number(process.env.POLL_MS ?? 5_000);

for (const [k, v] of Object.entries({ ADMIN_API_TOKEN: ADMIN_TOKEN, TELEGRAM_BOT_TOKEN: BOT_TOKEN, TELEGRAM_CHAT_ID: CHAT_ID })) {
  if (!v) throw new Error(`Set ${k} in .env`);
}

interface Approval {
  id: string;
  taskType: string;
  amount: string;
  expiresAt: number;
}

const tg = async <T>(method: string, body: Record<string, unknown>): Promise<T> => {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!json.ok) throw new Error(`Telegram ${method}: ${json.description}`);
  return json.result;
};

const agent = (path: string, init: RequestInit = {}) =>
  fetch(`${AGENT_URL}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${ADMIN_TOKEN}`, 'Content-Type': 'application/json' },
  });

const announced = new Set<string>();

async function pollApprovals(): Promise<void> {
  const res = await agent('/approvals');
  if (!res.ok) throw new Error(`GET /approvals → ${res.status}`);
  const { approvals } = (await res.json()) as { approvals: Approval[] };
  for (const a of approvals) {
    if (announced.has(a.id)) continue;
    announced.add(a.id);
    await tg('sendMessage', {
      chat_id: CHAT_ID,
      text: `⏳ ${a.taskType} of ${a.amount} needs approval\nexpires ${new Date(a.expiresAt).toLocaleString()}`,
      reply_markup: {
        inline_keyboard: [[
          { text: '✅ Approve', callback_data: `approve:${a.id}` },
          { text: '❌ Deny', callback_data: `deny:${a.id}` },
        ]],
      },
    });
  }
}

interface Update {
  update_id: number;
  callback_query?: {
    id: string;
    data?: string;
    message?: { chat: { id: number }; message_id: number; text?: string };
  };
}

async function handleUpdates(offset: number): Promise<number> {
  const updates = await tg<Update[]>('getUpdates', {
    offset,
    timeout: Math.floor(POLL_MS / 1000),
    allowed_updates: ['callback_query'],
  });
  for (const u of updates) {
    offset = u.update_id + 1;
    const q = u.callback_query;
    if (!q?.data || !q.message || String(q.message.chat.id) !== CHAT_ID) continue;
    const [decision, id] = q.data.split(':');
    if ((decision !== 'approve' && decision !== 'deny') || !id) continue;

    const res = await agent(`/approvals/${encodeURIComponent(id)}`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      result?: { success?: boolean; explorerUrl?: string; error?: string };
      error?: string;
    };
    let outcome: string;
    if (!res.ok) outcome = `⚠️ ${body.error ?? res.status}`;
    else if (decision === 'deny') outcome = '❌ Denied';
    else if (body.result?.success) outcome = `✅ Paid${body.result.explorerUrl ? `\n${body.result.explorerUrl}` : ''}`;
    else outcome = `⚠️ Approved but failed: ${body.result?.error ?? 'unknown error'}`;

    await tg('answerCallbackQuery', { callback_query_id: q.id });
    await tg('editMessageText', {
      chat_id: CHAT_ID,
      message_id: q.message.message_id,
      text: `${q.message.text ?? ''}\n\n${outcome}`,
    });
  }
  return offset;
}

async function main(): Promise<void> {
  console.log(`Forwarding approvals from ${AGENT_URL} to Telegram chat ${CHAT_ID}`);
  let offset = 0;
  for (;;) {
    try {
      await pollApprovals();
      offset = await handleUpdates(offset); // long-polls for up to POLL_MS
    } catch (err) {
      console.error(err instanceof Error ? err.message : err);
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
  }
}

void main();
