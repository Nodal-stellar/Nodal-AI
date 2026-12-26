/**
 * backend/ai/toolExamples.ts
 *
 * One example payload per built-in task type, rendered into the generated
 * task-type reference (see toolDocs.ts). `npm run tools:docs:check` fails when
 * a registered tool has no entry here, or when its example does not parse with
 * the tool's input schema, so the examples cannot drift from the schemas.
 *
 * Addresses are testnet placeholders: replace them before running a payload.
 */

const ACCOUNT = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
const USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const CONTRACT = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
const NANO_ACCOUNT = 'nano_3t6k35gi95xu6tergt6p69ck76ogmitsa8mnijtpxm9fkcm736xtoncuohr3';

export const TOOL_EXAMPLES: Readonly<Record<string, unknown>> = {
  nano_payment: {
    recipient: NANO_ACCOUNT,
    amountRaw: '1000000000000000000000000',
  },
  stellar_payment: {
    destination: ACCOUNT,
    amount: '10.5',
    assetCode: 'XLM',
    memo: 'invoice 42',
  },
  // `args` takes xdr.ScVal values (build them with nativeToScVal), which have
  // no JSON form, so this example calls a method without arguments.
  soroban_invoke: {
    contractId: CONTRACT,
    method: 'symbol',
    simulateOnly: true,
  },
  soroban_query: {
    contractId: CONTRACT,
    method: 'decimals',
  },
  x402_respond: {
    resource: 'https://api.example.com/forecast',
    amount: '0.01',
    assetCode: 'USDC',
    assetIssuer: USDC_ISSUER,
    payTo: ACCOUNT,
    nonce: '3f2c1a9e-5b7d-4c8e-9a1f-2d3b4c5e6f70',
    expiresAt: '2030-01-01T00:00:00Z',
  },
  account_info: {},
  change_trust: {
    assetCode: 'USDC',
    assetIssuer: USDC_ISSUER,
    action: 'add',
  },
  multisig_payment: {
    destination: ACCOUNT,
    amount: '25',
    additionalSigners: [USDC_ISSUER],
    minSignatures: 2,
  },
  batch_payment: {
    payments: [
      { destination: ACCOUNT, amount: '5' },
      { destination: USDC_ISSUER, amount: '12.5', assetCode: 'USDC', assetIssuer: USDC_ISSUER },
    ],
  },
  balance_check: {
    publicKey: ACCOUNT,
    assetCode: 'USDC',
    assetIssuer: USDC_ISSUER,
  },
  path_payment: {
    destination: ACCOUNT,
    sendAsset: { code: 'XLM' },
    sendAmount: '10',
    destAsset: { code: 'USDC', issuer: USDC_ISSUER },
    maxSlippageBps: 100,
  },
  fee_bump: {
    innerTxXdr: 'AAAAAgAAAAD...',
    feeAccount: ACCOUNT,
    baseFeeMultiplier: 2,
  },
  dex_offer: {
    action: 'create',
    selling: { code: 'XLM' },
    buying: { code: 'USDC', issuer: USDC_ISSUER },
    amount: '100',
    price: '0.12',
  },
  liquidity_pool: {
    action: 'info',
    liquidityPoolId: 'dd7b1ab831c273310ddbec6f97870aa83c2fbd78ce22aded37ecbf4f3380fac7',
  },
  stellar_toml: {
    domain: 'testanchor.stellar.org',
  },
  data_entry: {
    action: 'set',
    name: 'config_version',
    value: '2',
  },
  sequence_number: {
    action: 'get',
  },
  sponsored_account: {
    newAccountPublicKey: ACCOUNT,
    startingBalance: '0',
  },
  anchor_quote: {
    anchorQuoteUrl: 'https://testanchor.stellar.org/sep38',
    sellAsset: `stellar:USDC:${USDC_ISSUER}`,
    buyAsset: 'iso4217:NGN',
    sellAmount: '100',
    context: 'sep31',
  },
  soroban_deploy: {
    action: 'instantiate',
    wasmHash: 'a3f2c8e1d4b5967f0e2a1c3b4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f70',
  },
  swap: {
    sellAsset: { code: 'XLM' },
    buyAsset: { code: 'USDC', issuer: USDC_ISSUER },
    sellAmount: '50',
    maxSlippagePct: 1,
  },
  account_history: {
    publicKey: ACCOUNT,
    limit: 20,
  },
  set_options: {
    homeDomain: 'example.com',
  },
  soroban_event_query: {
    contractId: CONTRACT,
    fromLedger: 1000000,
    toLedger: 1000100,
    topics: [['transfer']],
  },
  stellar_identity_auth: {
    anchorUrl: 'https://testanchor.stellar.org',
  },
  cross_border_payment: {
    anchorDomain: 'testanchor.stellar.org',
    amount: '100',
    assetCode: 'USDC',
    assetIssuer: USDC_ISSUER,
    sender: { customerId: 'sender-123' },
    receiver: { customerId: 'receiver-456' },
  },
  friendbot: {
    publicKey: ACCOUNT,
  },
  ledger_info: {},
  network_status: {},
  offer_book: {
    sellingAsset: { code: 'XLM' },
    buyingAsset: { code: 'USDC', issuer: USDC_ISSUER },
    limit: 10,
  },
  soroban_storage: {
    contractId: CONTRACT,
    keys: ['Admin'],
  },
  claimable_balance: {
    action: 'create',
    assetCode: 'USDC',
    assetIssuer: USDC_ISSUER,
    amount: '25',
    claimants: [
      { destination: ACCOUNT, predicate: { type: 'beforeRelativeTime', seconds: 86400 } },
    ],
  },
};
