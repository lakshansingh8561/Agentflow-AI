
import { describe, it, expect } from "vitest";
import { z } from "zod";

import { toolRegistry } from "@/modules/agents/registry/tool-registry";
import type {
  AgentTool,
  AgentToolMetadata,
} from "@/modules/agents/registry/tool.types";

const inputSchema = z.object({
  query: z.string().min(1),
});

const outputSchema = z.object({
  message: z.string(),
});

type TestTool = AgentTool<typeof inputSchema, typeof outputSchema>;

function createTestTool(
  name: string,
  metadataOverrides: Partial<AgentToolMetadata> = {},
  executeOverride?: TestTool["execute"],
): TestTool {
  return {
    metadata: {
      name,
      description: "Search customer records.",
      category: "customers",
      tags: ["search", "customer"],
      riskLevel: "low",
      requiredPermissions: ["customers:read"],
      requiresApproval: false,
      ...metadataOverrides,
    },
    inputSchema,
    outputSchema,
    execute:
      executeOverride ??
      (async (input) => ({
        message: `Search completed for ${input.query}`,
      })),
  };
}

const testContext = {
  userId: "test-user",
  conversationId: "test-conversation",
};

describe("Tool Registry", () => {
  it("should register and retrieve a tool", () => {
    const tool = createTestTool("test_register_customer");

    toolRegistry.register(tool);

    expect(toolRegistry.has(tool.metadata.name)).toBe(true);
    expect(toolRegistry.get(tool.metadata.name)).toBe(tool);
  });

  it("should reject duplicate tool registration", () => {
    const tool = createTestTool("test_duplicate_customer");

    toolRegistry.register(tool);

    expect(() => toolRegistry.register(tool)).toThrow(
      'Tool "test_duplicate_customer" is already registered.',
    );
  });

  it("should reject lookup of an unregistered tool", () => {
    expect(() => toolRegistry.get("test_unknown_tool")).toThrow(
      'Tool "test_unknown_tool" is not registered.',
    );
  });

  it("should discover tools by category, tags, and permissions", () => {
    const tool = createTestTool("test_discover_customer", {
      category: "customer-discovery",
      tags: ["customer-search", "records"],
      requiredPermissions: ["customers:read", "customers:search"],
    });

    toolRegistry.register(tool);

    const results = toolRegistry.discover({
      category: "customer-discovery",
      tags: ["customer-search"],
      permissions: ["customers:read"],
    });

    expect(results).toContain(tool);
  });
});
