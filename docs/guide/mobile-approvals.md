# Approving from your phone (PWA)

The dashboard is an installable web app. Open it on a phone and use
"Add to Home screen" (Android Chrome: install prompt; iOS Safari: Share, Add to
Home Screen). It then opens full screen and caches its own files, so the shell
loads offline. The last approvals list is cached, so you can read it offline;
approving or denying needs a connection.

## Push notifications

When a task is held for approval the agent sends a Web Push to every subscribed
device. **The push has no payload.** It only wakes the app, which shows
"A payment is waiting for your decision". The amount and payee never pass through
the browser vendor's push service. Tap the notification, and the dashboard (which
needs your token) shows the approval, with a confirmation before approve or deny.

Set the agent's keys (generate a P-256 VAPID key pair with any VAPID tool):

```bash
VAPID_PUBLIC_KEY=...    # base64url, 65-byte uncompressed point
VAPID_PRIVATE_KEY=...   # base64url, 32-byte scalar
VAPID_SUBJECT=mailto:you@example.com
```

Then press **Notify me of new approvals** in the dashboard on each device. Without
the keys the button reports that push is not configured. Subscriptions are kept in
memory, so each device re-subscribes the next time the dashboard is opened after an
agent restart. Push needs HTTPS (or `localhost`).

## Not covered

- **Signed short-lived links.** The notification opens the dashboard; it does not
  carry a link that approves by itself, because that would let anyone holding the
  link decide a payment.
- **Lighthouse PWA audit and install on iOS/Android were not run** when this was
  written. The manifest uses the SVG icon with `sizes: any`; add 192 and 512 px PNG
  icons if a store or an older browser needs them.
