/**
 * scripts/replay.ts
 *
 * Re-run a recorded task against its recording, offline.
 *
 *   NODAL_RECORD_DIR=./recordings npm run replay -- <correlationId>
 *
 * Needs the same environment the agent normally starts with (config is
 * validated on import), but makes no network calls: every RPC result comes
 * from the recording.
 */

import { loadRecording, recordingPath } from '../backend/replay';

async function main(): Promise<void> {
  const id = process.argv[2];
  if (!id) {
    console.error('Usage: npm run replay -- <correlationId>');
    process.exit(2);
  }
  const task = loadRecording(recordingPath(id));
  const { PayFiAgent } = await import('../backend/agent');
  const agent = new PayFiAgent();
  const result = await agent.run({ type: task.type, payload: task.payload } as never);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.success ? 0 : 1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
