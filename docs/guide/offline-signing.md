# Offline (air-gapped) signing

For treasuries whose keys never touch an online machine. Nodal prepares the
transaction; a separate, offline machine signs it; Nodal verifies the result and
submits it.

## The flow

1. **Prepare** an unsigned transaction envelope (for example the `unsignedXDR` a
   `multisig_payment` task returns) and register it:

   ```bash
   curl -X POST "$AGENT_URL/offline/exports" -H "Authorization: Bearer $TOKEN" \
     -H 'Content-Type: application/json' -d '{"xdr":"AAAAAgAA..."}'
   ```

   The reply has the export `id`, the transaction hash, a short **fingerprint**,
   the envelope, and **frames**: the envelope cut into QR-sized pieces
   (`NODAL1|<id>|<n>/<total>|<chunk>`). Show the frames as an animated QR code, or
   save the envelope as a file.
2. **Sign offline.** Move the envelope (file, or scanned frames) to the offline
   machine, check the fingerprint, sign with the Stellar tooling of your choice and
   bring back the signed envelope. Frames can be scanned in any order.
3. **Import** it:

   ```bash
   curl -X POST "$AGENT_URL/offline/import" -H "Authorization: Bearer $TOKEN" \
     -H 'Content-Type: application/json' -d '{"id":"<export id>","signedXdr":"AAAAAgAA..."}'
   # or, from scanned frames:  -d '{"frames":["NODAL1|...","NODAL1|..."]}'
   ```

The dashboard has an **Offline signing** card with both steps.

## What is verified before anything is submitted

- The signed envelope must be **the same transaction** as the one prepared (same
  hash). Anything swapped on the way is rejected (`422 mismatch`).
- It must carry at least one signature, and **every** signature must verify for that
  hash with one of the expected signers: the agent's key plus any `signers` given
  at export. A stray or forged signature rejects the whole import
  (`422 bad_signature`).
- The export must still exist. Exports expire after 24 hours and are used up by a
  successful import, so one export cannot be submitted twice.

Whether the signatures meet the account's thresholds is decided by the network; a
transaction without enough signatures fails on submission.

## Limits

- Fee-bump envelopes are not supported for offline signing.
- Rendering the frames as QR images is up to the viewer; the dashboard shows the
  frames as text and offers the file, to avoid adding a QR dependency.
