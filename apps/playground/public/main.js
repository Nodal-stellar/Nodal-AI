const $ = (id) => document.getElementById(id);

let session;
let planId;

async function post(path, body = {}) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Session': session ?? '' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (HTTP ${res.status})`);
  return data;
}

/** Runs one action with the buttons disabled, reporting any error. */
async function run(message, action) {
  const buttons = [$('plan-button'), $('approve')];
  buttons.forEach((b) => (b.disabled = true));
  $('status').textContent = message;
  try {
    $('status').textContent = await action();
  } catch (err) {
    $('status').textContent = err.message;
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

$('goal-form').addEventListener('submit', (event) => {
  event.preventDefault();
  $('plan').hidden = true;
  $('explorer').hidden = true;

  run('Planning… the first plan also creates your testnet accounts.', async () => {
    session ??= (await post('/api/session')).session;
    const plan = await post('/api/plan', { goal: $('goal').value });
    planId = plan.id;
    $('steps').replaceChildren(
      ...plan.steps.map(({ amount, destination }) => {
        const item = document.createElement('li');
        const to = destination === 'friend' ? 'a second throwaway account' : destination;
        item.textContent = `Send ${amount} XLM to ${to}`;
        return item;
      })
    );
    $('source').textContent = plan.source === 'llm' ? 'Planned by an LLM.' : 'Planned by rules.';
    $('plan').hidden = false;
    return 'Nothing has been sent yet.';
  });
});

$('approve').addEventListener('click', () => {
  run('Submitting to testnet…', async () => {
    $('plan').hidden = true;
    const { hash, explorerUrl } = await post('/api/approve', { planId });
    $('explorer').href = explorerUrl;
    $('explorer').hidden = false;
    return `Landed on testnet: ${hash}`;
  });
});
