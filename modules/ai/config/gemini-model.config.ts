import { aiConfig } from "./ai.config";

/**
 * Returns a supported Gemini model.
 * Uses the configured default when no model is provided.
 */
export function getGeminiModel(model?: string): string {
  const selectedModel = model?.trim() || aiConfig.defaultModel;

  if (
    !aiConfig.supportedModels.includes(
      selectedModel as (typeof aiConfig.supportedModels)[number],
    )
  ) {
    throw new Error(
      `Unsupported Gemini model: ${selectedModel}. Supported models: ${aiConfig.supportedModels.join(", ")}`,
    );
  }

  return selectedModel;
}