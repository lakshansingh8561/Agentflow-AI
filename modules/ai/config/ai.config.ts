export const aiConfig = {
  provider: "gemini" as const,

  // Default Gemini model used when no environment override is provided.
  defaultModel: "gemini-3.5-flash-lite",

  // Only models explicitly listed here are accepted.
  supportedModels: ["gemini-3.5-flash-lite"] as const,

  defaultTemperature: 0.7,
  defaultMaxOutputTokens: 2048,
};