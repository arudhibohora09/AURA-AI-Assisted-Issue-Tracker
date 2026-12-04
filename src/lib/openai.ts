import OpenAI from 'openai';

const provider = (process.env.AI_PROVIDER || 'openai').toLowerCase();
const isOllama = provider === 'ollama';

export const isOpenAiConfigured = isOllama || Boolean(process.env.OPENAI_API_KEY);

/** Chat-completions model to use — swaps automatically based on AI_PROVIDER. */
export const AI_MODEL = isOllama ? process.env.OLLAMA_MODEL || 'llama3.2' : 'gpt-4o-mini';

/**
 * Model that can read screenshots (used only when a ticket has images attached). Ollama needs a vision model
 * pulled first (`ollama pull llama3.2-vision`); OpenAI's gpt-4o-mini reads images out of the box.
 */
export const AI_VISION_MODEL = isOllama ? process.env.OLLAMA_VISION_MODEL || 'llama3.2-vision' : process.env.OPENAI_VISION_MODEL || 'gpt-4o-mini';

let client: OpenAI | null = null;

export function getOpenAiClient(): OpenAI {
  if (!isOpenAiConfigured) {
    throw new Error(
      'OPENAI_API_KEY is not set. Add it to your .env file to enable AI features.'
    );
  }
  if (!client) {
    client = isOllama
      ? new OpenAI({ apiKey: 'ollama', baseURL: process.env.OLLAMA_BASE_URL || 'http://localhost:11434/v1' })
      : new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return client;
}
