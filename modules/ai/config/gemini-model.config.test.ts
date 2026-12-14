import { describe, expect, it } from "vitest";
import { getGeminiModel } from "./gemini-model.config";

describe("getGeminiModel", () => {
  it("returns the default model when no model is provided", () => {
    expect(getGeminiModel()).toBe("gemini-3.5-flash-lite");
  });

  it("returns the selected supported model", () => {
    expect(getGeminiModel("gemini-3.5-flash-lite")).toBe(
      "gemini-3.5-flash-lite",
    );
  });

  it("trims whitespace from the selected model", () => {
    expect(getGeminiModel(" gemini-3.5-flash-lite ")).toBe(
      "gemini-3.5-flash-lite",
    );
  });

  it("rejects unsupported models", () => {
    expect(() => getGeminiModel("unsupported-model")).toThrow(
      "Unsupported Gemini model: unsupported-model",
    );
  });

  it("uses the default model when the provided value is empty", () => {
    expect(getGeminiModel("  ")).toBe("gemini-3.5-flash-lite");
  });
});