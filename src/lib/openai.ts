import OpenAI from 'openai';

export const isOpenAiConfigured = Boolean(process.env.OPENAI_API_KEY);

let client: OpenAI | null = null;

export function getOpenAiClient(): OpenAI {
  if (!isOpenAiConfigured) {
    throw new Error(
      'OPENAI_API_KEY is not set. Add it to your .env file to enable AI features.'
    );
  }
  if (!client) {
    client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return client;
}
