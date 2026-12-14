import { describe, expect, it } from "vitest";

import {
  agentExecutionLimits,
  agentSystemInstructions,
} from "./agent-instructions";

describe("Agent Instructions", () => {
  it("should define all required instruction sections", () => {
    const requiredSections = [
      "RESPONSIBILITIES",
      "ALLOWED OPERATIONS",
      "RESTRICTED OPERATIONS",
      "TOOL SELECTION RULES",
      "INCOMPLETE OR UNCLEAR INSTRUCTIONS",
      "RESULT INTEGRITY",
      "EXECUTION LIMITS",
    ];

    for (const section of requiredSections) {
      expect(agentSystemInstructions).toContain(section);
    }
  });

  it("should define valid execution limits", () => {
    expect(agentExecutionLimits.maxSteps).toBeGreaterThan(0);
    expect(agentExecutionLimits.maxToolCalls).toBeGreaterThan(0);
    expect(agentExecutionLimits.maxRetriesPerTool).toBeGreaterThanOrEqual(0);
    expect(agentExecutionLimits.maxExecutionTimeMs).toBeGreaterThan(0);
  });

  it("should include configured execution limits in system instructions", () => {
    expect(agentSystemInstructions).toContain(
      String(agentExecutionLimits.maxSteps),
    );

    expect(agentSystemInstructions).toContain(
      String(agentExecutionLimits.maxToolCalls),
    );

    expect(agentSystemInstructions).toContain(
      String(agentExecutionLimits.maxRetriesPerTool),
    );

    expect(agentSystemInstructions).toContain(
      String(agentExecutionLimits.maxExecutionTimeMs),
    );
  });

  it("should prohibit fabricated tool results", () => {
    expect(agentSystemInstructions).toContain(
      "Never fabricate, modify, or assume tool results.",
    );
  });
});