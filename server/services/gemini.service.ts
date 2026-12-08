import { GoogleGenAI } from '@google/genai';

// Model used by every generation endpoint.
export const GEMINI_MODEL = 'gemini-3.5-flash';

// Minimal interface representing the Gemini models client capability for testing
export interface GeminiModelClient {
  models: {
    generateContent: (params: any) => Promise<{ text?: string | null }>;
  };
}

// Helper function for lazy initialization of GoogleGenAI to prevent crashing at startup if the key is missing.
// This module holds the only client instance of the server.
let aiClient: GoogleGenAI | GeminiModelClient | null = null;

export function __setAiClientForTesting(client: GeminiModelClient | null) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Test client injection is prohibited in production.');
  }
  aiClient = client;
}

export function getGeminiClient(): GoogleGenAI | GeminiModelClient {
  if (!aiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
      throw new Error("GEMINI_API_KEY environment variable is required. Please set it in Settings > Secrets.");
    }
    aiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiClient;
}
