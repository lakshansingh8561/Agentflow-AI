
import "server-only";

import { ChatGoogle } from "@langchain/google/node";
import { aiConfig } from "@/modules/ai/config/ai.config";
import { getGeminiModel } from "@/modules/ai/config/gemini-model.config";

/**
 * Load the existing Gemini configuration.
 */
const apiKey = process.env.GEMINI_API_KEY;
const model = getGeminiModel(process.env.GEMINI_MODEL);

/**
 * Validate the required Gemini API configuration.
 */
if (!apiKey) {
  throw new Error("GEMINI_API_KEY is missing from environment variables.");
}

if (
  !aiConfig.supportedModels.includes(
    model as (typeof aiConfig.supportedModels)[number],
  )
) {
  throw new Error(`Unsupported Gemini model: ${model}`);
}

/**
 * LangChain-compatible Gemini model.
 *
 * Uses the existing Gemini API key, model configuration,
 * and Interactions API integration.
 */
export const geminiChatModel = new ChatGoogle({
  apiKey,
  model,
  apiHandler: "interactions",
  temperature: aiConfig.defaultTemperature,
  maxOutputTokens: aiConfig.defaultMaxOutputTokens,
});
