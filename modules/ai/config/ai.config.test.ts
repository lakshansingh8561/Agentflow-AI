import { describe, expect, it } from "vitest";
import { aiConfig } from "./ai.config";

describe("AI configuration", () => {
  it("uses Gemini as the configured provider", () => {
    expect(aiConfig.provider).toBe("gemini");
  });

  it("defines the expected default Gemini model", () => {
    expect(aiConfig.defaultModel).toBe("gemini-3.5-flash-lite");
  });

  it("includes the default model in supported models", () => {
    expect(aiConfig.supportedModels).toContain(
      aiConfig.defaultModel,
    );
  });

  it("defines valid default generation settings", () => {
    expect(aiConfig.defaultTemperature).toBe(0.7);
    expect(aiConfig.defaultMaxOutputTokens).toBe(2048);
  });
});