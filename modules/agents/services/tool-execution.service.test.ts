
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { withUser } from "@/lib/security/with-user";
import { toolRegistry } from "@/modules/agents/registry/tool-registry";
import type {
  AgentTool,
  AgentToolMetadata,
  ToolExecutionContext,
} from "@/modules/agents/registry/tool.types";
import type { AgentToolCall } from "@/modules/agents/types/agent.types";

import { assertToolPermissions } from "@/modules/agents/services/tool-permission.service";
import { executeAgentTool } from "@/modules/agents/services/tool-execution.service";

import { customerSearchTool } from "@/modules/agents/tools/customer-search/customer-search.tool";

vi.mock("@/lib/security/with-user", () => ({
  withUser: vi.fn(),
}));

vi.mock("@/modules/agents/services/tool-permission.service", () => ({
  assertToolPermissions: vi.fn(),
}));

const mockWithUser = vi.mocked(withUser);
const mockAssertToolPermissions = vi.mocked(assertToolPermissions);

const mockCreate = vi.fn();
const mockUpdate = vi.fn();
const mockQueryRaw = vi.fn();

const mockTransaction = {
  agent_tool_executions: {
    create: mockCreate,
    update: mockUpdate,
  },
  $queryRaw: mockQueryRaw,
};

const context: ToolExecutionContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  conversationId: "22222222-2222-4222-8222-222222222222",
};

const inputSchema = z.object({
  query: z.string().min(1),
});

const outputSchema = z.object({
  message: z.string(),
});

type TestTool = AgentTool<typeof inputSchema, typeof outputSchema>;

let toolCounter = 0;

function registerTestTool(
  options: {
    requiresApproval?: boolean;
    execute?: TestTool["execute"];
    outputSchema?: typeof outputSchema;
  } = {},
) {
  const name = `execution_test_tool_${++toolCounter}`;

  const metadata: AgentToolMetadata = {
    name,
    description: "Test execution tool",
    category: "testing",
    tags: ["test"],
    riskLevel: "low",
    requiredPermissions: [],
    requiresApproval: options.requiresApproval ?? false,
  };

  const tool: TestTool = {
    metadata,
    inputSchema,
    outputSchema: options.outputSchema ?? outputSchema,
    execute:
      options.execute ??
      (async (input) => ({
        message: `Processed ${input.query}`,
      })),
  };

  toolRegistry.register(tool);

  return tool;
}

function createToolCall(name: string): AgentToolCall {
  return {
    id: `call_${toolCounter}`,
    name,
    arguments: {
      query: "customer records",
    },
  };
}

describe("Tool Execution Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockWithUser.mockImplementation(async (_userId, callback) => {
      return callback(mockTransaction as never);
    });

    mockAssertToolPermissions.mockResolvedValue(undefined);

    mockCreate.mockResolvedValue({
      id: "55555555-5555-4555-8555-555555555555",
    });

    mockUpdate.mockResolvedValue({ id: "55555555-5555-4555-8555-555555555555" });

    mockQueryRaw.mockResolvedValue([{ consumed: true }]);
  });

  it("should execute a registered tool successfully", async () => {
    const tool = registerTestTool();
    const toolCall = createToolCall(tool.metadata.name);

    const result = await executeAgentTool(toolCall, context);

    expect(result).toEqual({
      toolCallId: toolCall.id,
      toolName: tool.metadata.name,
      success: true,
      result: {
        message: "Processed customer records",
      },
    });

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tool_call_id: toolCall.id,
          user_id: context.userId,
          conversation_id: context.conversationId,
          status: "pending",
        }),
      }),
    );

    expect(mockUpdate).toHaveBeenCalledTimes(2);
  });

  it("should reject an unregistered tool", async () => {
    const result = await executeAgentTool(
      {
        id: "unknown_call",
        name: "unregistered_tool",
        arguments: {},
      },
      context,
    );

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not registered/i);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("should reject invalid tool arguments before claiming execution", async () => {
    const tool = registerTestTool();

    const result = await executeAgentTool(
      {
        id: "invalid_input_call",
        name: tool.metadata.name,
        arguments: { query: 123 },
      },
      context,
    );

    expect(result.success).toBe(false);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("should reject execution when workspace permissions fail", async () => {
    const tool = registerTestTool();

    mockAssertToolPermissions.mockRejectedValue(
      new Error("User is not authorized."),
    );

    const result = await executeAgentTool(
      createToolCall(tool.metadata.name),
      context,
    );

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not authorized/i);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("should block customer search when workspace access is denied", async () => {
    if (!toolRegistry.has(customerSearchTool.metadata.name)) {
      toolRegistry.register(customerSearchTool);
    }

    const toolCall: AgentToolCall = {
      id: "unauthorized_customer_search",
      name: customerSearchTool.metadata.name,
      arguments: {
        workspaceId: "33333333-3333-4333-8333-333333333333",
        name: "Rahul",
        limit: 20,
        offset: 0,
      },
    };

    mockAssertToolPermissions.mockRejectedValue(
      new Error("User is not authorized."),
    );

    const result = await executeAgentTool(toolCall, context);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not authorized/i);

    expect(mockAssertToolPermissions).toHaveBeenCalledWith(
      customerSearchTool.metadata,
      expect.objectContaining({
        workspaceId: toolCall.arguments.workspaceId,
      }),
      context,
    );

    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockWithUser).not.toHaveBeenCalled();
  });

  it("should reject a tool that requires approval when no approval ID is supplied", async () => {
    const tool = registerTestTool({ requiresApproval: true });

    const result = await executeAgentTool(
      createToolCall(tool.metadata.name),
      context,
    );

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/requires human approval/i);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockQueryRaw).not.toHaveBeenCalled();
  });

  it("should consume approval before executing an approval-required tool", async () => {
    const tool = registerTestTool({ requiresApproval: true });
    const toolCall = createToolCall(tool.metadata.name);
    const approvalId = "44444444-4444-4444-8444-444444444444";

    const result = await executeAgentTool(toolCall, context, {
      approvalId,
    });

    expect(result.success).toBe(true);
    expect(mockQueryRaw).toHaveBeenCalled();
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it("should reject an approval that cannot be consumed", async () => {
    const tool = registerTestTool({ requiresApproval: true });

    mockQueryRaw.mockResolvedValue([{ consumed: false }]);

    const result = await executeAgentTool(
      createToolCall(tool.metadata.name),
      context,
      {
        approvalId: "44444444-4444-4444-8444-444444444444",
      },
    );

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/approval is invalid/i);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("should reject duplicate execution claims", async () => {
    const tool = registerTestTool();

    mockCreate.mockRejectedValue(
      new Error("Unique constraint violation"),
    );

    const execute = vi.fn(async () => ({
      message: "Should not execute",
    }));

    // Register a separate tool with an observable execution handler.
    const observableTool = registerTestTool({ execute });
    const toolCall = createToolCall(observableTool.metadata.name);

    const result = await executeAgentTool(toolCall, context);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/unique constraint/i);
    expect(execute).not.toHaveBeenCalled();

    // The first registered tool is intentionally unused.
    expect(tool.metadata.name).not.toBe(observableTool.metadata.name);
  });

  it("should reject invalid tool output and record failure", async () => {
    const invalidOutputSchema = z.object({
      message: z.number(),
    });

    const invalidTool = {
      metadata: {
        name: `execution_invalid_output_${++toolCounter}`,
        description: "Invalid output test",
        category: "testing",
        tags: ["test"],
        riskLevel: "low" as const,
        requiredPermissions: [],
        requiresApproval: false,
      },
      inputSchema,
      outputSchema: invalidOutputSchema,
      execute: async () => ({
        message: "Invalid output",
      }),
    };

    toolRegistry.register(invalidTool);

    const result = await executeAgentTool(
      createToolCall(invalidTool.metadata.name),
      context,
    );

    expect(result.success).toBe(false);
    expect(mockUpdate).toHaveBeenCalledTimes(2);

    expect(mockUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "failed",
        }),
      }),
    );
  });

  it("should reject an approval ID supplied to a tool that does not require approval", async () => {
    const tool = registerTestTool();

    const result = await executeAgentTool(
      createToolCall(tool.metadata.name),
      context,
      {
        approvalId: "44444444-4444-4444-8444-444444444444",
      },
    );

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/does not require approval/i);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("should reject an invalid timeout before claiming execution", async () => {
    const tool = registerTestTool();

    const result = await executeAgentTool(
        createToolCall(tool.metadata.name),
        context,
        { timeoutMs: 0 },
    );

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/timeout must be a positive number/i);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

    it("should record a synchronous tool execution failure", async () => {
        const tool = registerTestTool({
            execute: (() => {
            throw new Error("Synchronous tool failure");
            }) as TestTool["execute"],
        });

        const result = await executeAgentTool(
            createToolCall(tool.metadata.name),
            context,
        );

        expect(result.success).toBe(false);
        expect(result.error).toBe("Synchronous tool failure");

        expect(mockUpdate).toHaveBeenCalledTimes(2);
        expect(mockUpdate).toHaveBeenLastCalledWith(
            expect.objectContaining({
            data: expect.objectContaining({
                status: "failed",
                error: "Synchronous tool failure",
            }),
            }),
        );
    });
});
