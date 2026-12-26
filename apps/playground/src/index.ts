import { createApp } from './app';
import { testnet } from './testnet';

const { LLM_URL, LLM_API_KEY, LLM_MODEL, PORT = '8080', TRUST_PROXY_HOPS = '0' } = process.env;

const llm =
  LLM_URL && LLM_API_KEY && LLM_MODEL
    ? { url: LLM_URL, apiKey: LLM_API_KEY, model: LLM_MODEL }
    : undefined;

createApp({ testnet, trustProxyHops: Number(TRUST_PROXY_HOPS), ...(llm ? { llm } : {}) }).listen(
  Number(PORT),
  () => console.log(`Playground on port ${PORT} (testnet, ${llm ? 'LLM' : 'mock'} planner)`)
);
