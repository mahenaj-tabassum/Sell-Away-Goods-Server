import { GoogleGenAI } from "@google/genai";

// Each individual Gemini request gets at most 8 seconds.
export const AI_TIMEOUT_MS = 8_000;

let client;

export const isAIConfigured = () => Boolean(process.env.GEMINI_API_KEY);

export const getAI = () => {
  if (!client) {
    if (!isAIConfigured()) {
      throw new Error("GEMINI_API_KEY is not configured");
    }

    client = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        timeout: AI_TIMEOUT_MS,
      },
    });
  }

  return client;
};

export const getAIModel = () => process.env.GEMINI_MODEL || "gemini-2.5-flash";
