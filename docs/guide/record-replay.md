# Record and replay a failed task

Reproducing a failed payment normally needs the same network state. Recording the
RPC and Horizon responses lets anyone replay the failure offline.

## Record

```bash
NODAL_RECORD_DIR=./recordings   # unset by default: nothing is recorded
```

Each task writes `./recordings/<correlationId>.jsonl`: the task, then every RPC
call made through the retry wrapper, in order, with its result or error. The
correlation id is in the task result and in the logs.

## Replay

```bash
NODAL_RECORD_DIR=./recordings npm run replay -- <correlationId>
```

This starts an agent with the same environment, runs the recorded task, and answers
every RPC call from the recording, in order, without touching the network. A
recorded failure is thrown again, so the same error reproduces. Attach the
`.jsonl` file to a bug report or turn it into a test fixture.

## What is not recorded

- Keys that look secret (secret, seed, mnemonic, private, password, token,
  authorization, api key) are dropped, and any Stellar secret key (`S...`) or
  `Bearer` token inside a string is replaced with `[redacted]`. The task payload is
  sanitized the same way, so a replay of a task that carried a secret will not have
  it. Files are written with mode 0600.
- Recordings still contain addresses and balances. Treat them like logs.

## Limits

- Only calls made through `withRetry` are captured. A call that bypasses it is not
  recorded and will use the network on replay.
- Results are stored as JSON, so a result that is a class instance with methods
  (a loaded account, for example) comes back as a plain object.
- Replay uses the recording's order, so a task that makes calls in a different
  order than it did when recorded will see the wrong responses. That is a sign the
  code changed since the recording.
- The command is `npm run replay -- <id>`; it is not a subcommand of the `nodal` binary.
