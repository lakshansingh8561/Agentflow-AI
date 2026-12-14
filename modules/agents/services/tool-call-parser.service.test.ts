
import { AIMessage } from "@langchain/core/messages";
import { describe, it, expect } from "vitest";

import { parseToolCalls } from "@/modules/agents/services/tool-call-parser.service";
import { toolRegistry } from "@/modules/agents/registry/tool-registry";
import type { AgentTool } from "@/modules/agents/registry/tool.types";
import { z } from "zod";

const inputSchema = z.object({
  query: z.string().min(1),
});

const outputSchema = z.object({
  message: z.string(),
});

const testTool: AgentTool<typeof inputSchema, typeof outputSchema> = {
  metadata: {
    name: "parser_test_tool",
    description: "A tool for testing argument parsing.",
    category: "testing",
    tags: ["test"],
    riskLevel: "low",
    requiredPermissions: [],
    requiresApproval: false,
  },
  inputSchema,
  outputSchema,
  execute: async () => ({ message: "Executed" }),
};

describe("Tool Call Parser", () => {
  it("should parse a valid registered tool call", () => {
    if (!toolRegistry.has(testTool.metadata.name)) {
      toolRegistry.register(testTool);
    }

    const message = new AIMessage({
      content: "",
      tool_calls: [
        {
          id: "call-1",
          name: "parser_test_tool",
          args: { query: "Rahul" },
          type: "tool_call",
        },
      ],
    });

    const result = parseToolCalls(message);

    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0]).toEqual({
      id: "call-1",
      name: "parser_test_tool",
      arguments: { query: "Rahul" },
    });
    expect(result.errors).toHaveLength(0);
  });

  it("should reject an unknown tool", () => {
    const message = new AIMessage({
      content: "",
      tool_calls: [
        {
          id: "call-2",
          name: "unknown_parser_tool",
          args: {},
          type: "tool_call",
        },
      ],
    });

    const result = parseToolCalls(message);

    expect(result.toolCalls).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].message).toContain("Unknown tool");
  });

  it("should reject invalid tool arguments", () => {
    if (!toolRegistry.has(testTool.metadata.name)) {
      toolRegistry.register(testTool);
    }

    const message = new AIMessage({
      content: "",
      tool_calls: [
        {
          id: "call-3",
          name: "parser_test_tool",
          args: { query: 123 },
          type: "tool_call",
        },
      ],
    });

    const result = parseToolCalls(message);

    expect(result.toolCalls).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].toolCallId).toBe("call-3");
  });

  it("should preserve malformed tool-call errors", () => {
    const message = new AIMessage({
      content: "",
      invalid_tool_calls: [
        {
          id: "call-4",
          name: "parser_test_tool",
          args: '{"query":',
          error: "Invalid JSON arguments",
          type: "invalid_tool_call",
        },
      ],
    });

    const result = parseToolCalls(message);

    expect(result.toolCalls).toHaveLength(0);
    expect(result.errors).toEqual([
      {
        toolCallId: "call-4",
        toolName: "parser_test_tool",
        message: "Invalid JSON arguments",
      },
    ]);
  });

  it("should return empty arrays when no tool calls exist", () => {
    const result = parseToolCalls(new AIMessage({ content: "Hello" }));

    expect(result.toolCalls).toHaveLength(0);
    expect(result.errors).toHaveLength(0);
  });

  it("should not execute a tool while parsing", () => {
    let executionCount = 0;

    const executionTestTool: AgentTool<
      typeof inputSchema,
      typeof outputSchema
    > = {
      ...testTool,
      metadata: {
        ...testTool.metadata,
        name: "parser_no_execution_tool",
      },
      execute: async () => {
        executionCount += 1;
        return { message: "Executed" };
      },
    };

    if (!toolRegistry.has(executionTestTool.metadata.name)) {
      toolRegistry.register(executionTestTool);
    }

    const message = new AIMessage({
      content: "",
      tool_calls: [
        {
          id: "call-5",
          name: "parser_no_execution_tool",
          args: { query: "test" },
          type: "tool_call",
        },
      ],
    });

    parseToolCalls(message);

    expect(executionCount).toBe(0);
  });
});
