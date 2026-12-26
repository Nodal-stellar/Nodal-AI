// Service worker registration and Web Push subscription for the approvals app.

export function registerPwa(): void {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
}

/** Forget cached approvals, for logout. */
export function clearOfflineData(): void {
  navigator.serviceWorker?.controller?.postMessage('clear-data');
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Ask permission, subscribe, and register the subscription with the agent. */
export async function enablePush(apiUrl: string, token: string): Promise<void> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    throw new Error('Push notifications are not supported on this device');
  }
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Notification permission was not granted');
  }
  const keyRes = await fetch(`${apiUrl}/push/vapid-key`);
  if (!keyRes.ok) throw new Error('The agent has no push keys configured');
  const { publicKey } = (await keyRes.json()) as { publicKey: string };

  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(publicKey),
    }));
  const res = await fetch(`${apiUrl}/push/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(subscription.toJSON()),
  });
  if (!res.ok) throw new Error('The agent rejected the push subscription');
}
