
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const { registerMock } = vi.hoisted(() => ({
  registerMock: vi.fn(),
}));

vi.mock("@/modules/agents/registry/register-business-tools", () => ({
  registerBusinessTools: registerMock,
}));

import { toolRegistry } from "@/modules/agents/registry/tool-registry";
import { getGeminiToolDefinitions } from "@/modules/agents/registry/gemini-tool-definitions";
import type { AgentTool } from "@/modules/agents/registry/tool.types";

const inputSchema = z.object({
  query: z.string().min(1),
});

const outputSchema = z.object({
  message: z.string(),
});

function createTestTool(name: string): AgentTool<typeof inputSchema, typeof outputSchema> {
  return {
    metadata: {
      name,
      description: `Test tool: ${name}`,
      category: "testing",
      tags: ["test"],
      riskLevel: "low",
      requiredPermissions: [],
      requiresApproval: false,
    },
    inputSchema,
    outputSchema,
    execute: async () => ({ message: "Test completed" }),
  };
}

describe("Gemini Tool Definitions", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    for (const name of ["customer_search", "email_generator"]) {
      if (!toolRegistry.has(name)) {
        toolRegistry.register(createTestTool(name));
      }
    }
  });

  it("should return all registered tool definitions", () => {
    const definitions = getGeminiToolDefinitions();

    expect(definitions.map((tool) => tool.name)).toEqual(
      expect.arrayContaining(["customer_search", "email_generator"]),
    );
  });

  it("should return only the requested tool definitions", () => {
    const definitions = getGeminiToolDefinitions([
      "customer_search",
      "email_generator",
    ]);

    expect(definitions.map((tool) => tool.name)).toEqual([
      "customer_search",
      "email_generator",
    ]);
  });

  it("should return an empty array when no requested tools are registered", () => {
    const definitions = getGeminiToolDefinitions(["unknown_test_tool"]);

    expect(definitions).toEqual([]);
  });
});
