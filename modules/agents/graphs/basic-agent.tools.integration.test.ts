
import { AIMessage } from "@langchain/core/messages";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { MemorySaver } from "@langchain/langgraph";
import { createBasicAgentGraph } from "./basic-agent.graph";
import { Command } from "@langchain/langgraph";

const approvalTestGraph = createBasicAgentGraph(new MemorySaver());

const {
  invokeMock,
  plannerInvokeMock,
  finalResponseInvokeMock,
  createTaskPlanMock,
  executeAgentToolMock,
  createToolApprovalMock,
} = vi.hoisted(() => ({
  invokeMock: vi.fn(),
  plannerInvokeMock: vi.fn(),
  createTaskPlanMock: vi.fn(),
  executeAgentToolMock: vi.fn(),
  createToolApprovalMock: vi.fn(),
  finalResponseInvokeMock: vi.fn(),
}));

vi.mock("@/modules/ai/providers/gemini.provider", () => ({
  geminiProvider: {},
}));

vi.mock("@/modules/agents/providers/gemini-agent.model", () => ({
  createGeminiAgentModel: () => ({
    invoke: invokeMock,
  }),
  geminiAgentModel: {
    invoke: invokeMock,
  },
}));

vi.mock("@/modules/agents/providers/gemini-chat.model", () => ({
  geminiChatModel: {
    invoke: (messages: Array<{ content: unknown }>) => {
      const isFinalResponse = messages.some(
        (message) =>
          typeof message.content === "string" &&
          message.content.includes("FINAL RESPONSE RULES"),
      );

      return isFinalResponse
        ? finalResponseInvokeMock(messages)
        : plannerInvokeMock(messages);
    },
  },
}));

vi.mock("@/modules/agents/services/tool-execution.service", () => ({
  executeAgentTool: executeAgentToolMock,
}));

vi.mock("@/modules/agents/services/tool-approval.service", () => ({
  createToolApproval: createToolApprovalMock,
}));

import { basicAgentTestGraph as basicAgentGraph } from "./basic-agent.test-graph";
import { toolRegistry } from "@/modules/agents/registry/tool-registry";
import type { AgentTool } from "@/modules/agents/registry/tool.types";

const inputSchema = z.object({
  query: z.string().min(1),
});

const outputSchema = z.object({
  message: z.string(),
});

const testTool: AgentTool<typeof inputSchema, typeof outputSchema> = {
  metadata: {
    name: "graph_test_tool",
    description: "A tool for graph integration testing.",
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

const approvalTestTool: AgentTool<typeof inputSchema, typeof outputSchema> = {
  metadata: {
    name: "approval_test_tool",
    description: "A tool requiring approval for graph integration testing.",
    category: "testing",
    tags: ["test"],
    riskLevel: "medium",
    requiredPermissions: [],
    requiresApproval: true,
  },
  inputSchema,
  outputSchema,
  execute: async () => ({ message: "Approved execution" }),
};

const initialState = {
  userId: "test-user",
  conversationId: "test-conversation",
  userInstruction: "Find a customer",
  objective: "",
  plan: null,
  currentStep: 0,
  toolCalls: [],
  toolResults: [],
  completedStepIds: [],
  plannedToolExecutions: [],
  pendingToolCall: null,
  pendingApprovalId: null,
  errors: [],
  status: "idle" as const,
  finalResponse: "",
};

describe("Basic Agent Graph Tool Calling", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    
    finalResponseInvokeMock.mockResolvedValue({
      content: "Successfully found the Acme customer.",
    });

    plannerInvokeMock.mockResolvedValue({
      text: JSON.stringify({
        objective: "Find a customer",
        steps: [
          {
            id: "step-1",
            description: "Search for a customer.",
            dependsOn: [],
            requiredTools: ["graph_test_tool"],
          },
        ],
        requiresClarification: false,
        clarificationQuestion: null,
      }),
    });

    executeAgentToolMock.mockResolvedValue({
      toolCallId: "call-1",
      toolName: "graph_test_tool",
      success: true,
      result: { message: "Executed" },
    });

    if (!toolRegistry.has(testTool.metadata.name)) {
      toolRegistry.register(testTool);
    }

    if (!toolRegistry.has(approvalTestTool.metadata.name)) {
      toolRegistry.register(approvalTestTool);
    }

    createToolApprovalMock.mockResolvedValue({
      id: "approval-1",
      tool_call_id: "approval-call-1",
      tool_name: "approval_test_tool",
      status: "pending",
    });

    createTaskPlanMock.mockResolvedValue({
      objective: "Find a customer",
      steps: [
        {
          id: "step-1",
          description: "Search for a customer.",
          dependsOn: [],
          requiredTools: ["graph_test_tool"],
        },
      ],
      requiresClarification: false,
      clarificationQuestion: null,
    });
  });

  it("should execute validated tool calls and record their results", async () => {
    invokeMock
    .mockResolvedValueOnce(
      new AIMessage({
        content: "",
        tool_calls: [
          {
            id: "call-1",
            name: "graph_test_tool",
            args: { query: "Acme" },
            type: "tool_call",
          },
        ],
      }),
    )
    .mockResolvedValueOnce(
      new AIMessage({
        content: "Successfully found the Acme customer.",
      }),
    );

    const result = await basicAgentGraph.invoke(initialState);

    expect(executeAgentToolMock).toHaveBeenCalledTimes(1);

    expect(executeAgentToolMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "call-1",
        name: "graph_test_tool",
        arguments: { query: "Acme" },
      }),
      expect.objectContaining({
        userId: "test-user",
        conversationId: "test-conversation",
      }),
      expect.objectContaining({
        approvalId: undefined,
      }),
    );

    expect(result.status).toBe("completed");
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolResults).toContainEqual(
      expect.objectContaining({
        toolCallId: "call-1",
        toolName: "graph_test_tool",
        success: true,
      }),
    );

    expect(result.completedStepIds).toContain("step-1");
    expect(result.finalResponse).toBe(
      "Successfully found the Acme customer.",
    );
  });

  it("should reject unknown tool calls", async () => {
    invokeMock.mockResolvedValueOnce(
      new AIMessage({
        content: "",
        tool_calls: [
          {
            id: "call-2",
            name: "unknown_graph_tool",
            args: {},
            type: "tool_call",
          },
        ],
      }),
    );

    const result = await basicAgentGraph.invoke(initialState);

    expect(result.status).toBe("failed");
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: "INVALID_TOOL_CALL",
        message: expect.stringContaining("Unknown tool"),
        recoverable: false,
      }),
    );
  });

  it("should reject invalid tool arguments", async () => {
    invokeMock.mockResolvedValueOnce(
      new AIMessage({
        content: "",
        tool_calls: [
          {
            id: "call-3",
            name: "graph_test_tool",
            args: { query: 123 },
            type: "tool_call",
          },
        ],
      }),
    );

    const result = await basicAgentGraph.invoke(initialState);

    expect(result.status).toBe("failed");
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: "INVALID_TOOL_CALL",
        message: expect.stringContaining("graph_test_tool"),
        recoverable: false,
      }),
    );
  });
  it("should retry transient tool failures and succeed", async () => {
    executeAgentToolMock
      .mockResolvedValueOnce({
        toolCallId: "call-1",
        toolName: "graph_test_tool",
        success: false,
        error: "Service unavailable",
      })
      .mockResolvedValueOnce({
        toolCallId: "call-1-retry-1",
        toolName: "graph_test_tool",
        success: true,
        result: { message: "Executed after retry" },
      });

    invokeMock.mockResolvedValueOnce(
      new AIMessage({
        content: "",
        tool_calls: [
          {
            id: "call-1",
            name: "graph_test_tool",
            args: { query: "Acme" },
            type: "tool_call",
          },
        ],
      }),
    );

    const result = await basicAgentGraph.invoke(initialState);

    expect(executeAgentToolMock).toHaveBeenCalledTimes(2);
    expect(executeAgentToolMock.mock.calls[1][0]).toEqual(
      expect.objectContaining({
        id: "call-1-retry-1",
        name: "graph_test_tool",
      }),
    );
    expect(result.status).toBe("completed");
    expect(result.toolResults).toHaveLength(1);
    expect(result.toolResults[0].success).toBe(true);
  });

  it("should not retry non-retryable tool failures", async () => {
    invokeMock.mockResolvedValueOnce(
      new AIMessage({
        content: "",
        tool_calls: [
          {
            id: "call-1",
            name: "graph_test_tool",
            args: { query: "Acme" },
            type: "tool_call",
          },
        ],
      }),
    );

    executeAgentToolMock.mockResolvedValueOnce({
      toolCallId: "call-1",
      toolName: "graph_test_tool",
      success: false,
      error: "Invalid arguments",
    });

    const result = await basicAgentGraph.invoke(initialState);

    expect(executeAgentToolMock).toHaveBeenCalledTimes(1);
    expect(result.status).toBe("failed");
  });

  it("should stop retrying after the configured retry limit", async () => {
    invokeMock.mockResolvedValueOnce(
      new AIMessage({
        content: "",
        tool_calls: [
          {
            id: "call-1",
            name: "graph_test_tool",
            args: { query: "Acme" },
            type: "tool_call",
          },
        ],
      }),
    );

    executeAgentToolMock
      .mockResolvedValueOnce({
        toolCallId: "call-1",
        toolName: "graph_test_tool",
        success: false,
        error: "Service unavailable",
      })
      .mockResolvedValueOnce({
        toolCallId: "call-1-retry-1",
        toolName: "graph_test_tool",
        success: false,
        error: "Service unavailable",
      })
      .mockResolvedValueOnce({
        toolCallId: "call-1-retry-2",
        toolName: "graph_test_tool",
        success: false,
        error: "Service unavailable",
      });

    const result = await basicAgentGraph.invoke(initialState);

    expect(executeAgentToolMock).toHaveBeenCalledTimes(3);
    expect(result.status).toBe("failed");
  });

  it("should pause and resume execution when a tool requires approval", async () => {
    plannerInvokeMock.mockResolvedValueOnce({
      text: JSON.stringify({
        objective: "Execute an approved action",
        steps: [
          {
            id: "step-1",
            description: "Execute the approval-required tool.",
            dependsOn: [],
            requiredTools: ["approval_test_tool"],
          },
        ],
        requiresClarification: false,
        clarificationQuestion: null,
      }),
    });

    invokeMock.mockResolvedValueOnce(
      new AIMessage({
        content: "",
        tool_calls: [
          {
            id: "approval-call-1",
            name: "approval_test_tool",
            args: { query: "Approved action" },
            type: "tool_call",
          },
        ],
      }),
    );

    const config = {
      configurable: {
        thread_id: "approval-pause-test",
      },
    };

    // First invocation: graph must pause for approval.
    const pausedResult = await approvalTestGraph.invoke(
      initialState,
      config,
    );

    expect(createToolApprovalMock).toHaveBeenCalledTimes(1);
    expect(pausedResult.status).toBe("awaiting_approval");
    expect(pausedResult.pendingApprovalId).toBe("approval-1");
    expect(executeAgentToolMock).not.toHaveBeenCalled();

    // Prepare the approved tool execution result.
    executeAgentToolMock.mockResolvedValueOnce({
      toolCallId: "approval-call-1",
      toolName: "approval_test_tool",
      success: true,
      result: { message: "Approved execution" },
    });

    // Second invocation: resume the paused graph.
    const resumedResult = await approvalTestGraph.invoke(
      new Command({
        resume: { approved: true },
      }),
      config,
    );

    expect(executeAgentToolMock).toHaveBeenCalledTimes(1);
    expect(executeAgentToolMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "approval-call-1",
        name: "approval_test_tool",
      }),
      expect.objectContaining({
        userId: "test-user",
        conversationId: "test-conversation",
      }),
      expect.objectContaining({
        approvalId: "approval-1",
      }),
    );

    expect(resumedResult.status).toBe("completed");
    expect(resumedResult.pendingApprovalId).toBeNull();
    expect(resumedResult.pendingToolCall).toBeNull();
  });

  it("should cancel execution when approval is rejected", async () => {
    plannerInvokeMock.mockResolvedValueOnce({
      text: JSON.stringify({
        objective: "Execute an approved action",
        steps: [
          {
            id: "step-1",
            description: "Execute the approval-required tool.",
            dependsOn: [],
            requiredTools: ["approval_test_tool"],
          },
        ],
        requiresClarification: false,
        clarificationQuestion: null,
      }),
    });

    invokeMock.mockResolvedValueOnce(
      new AIMessage({
        content: "",
        tool_calls: [
          {
            id: "rejected-call-1",
            name: "approval_test_tool",
            args: { query: "Rejected action" },
            type: "tool_call",
          },
        ],
      }),
    );

    const config = {
      configurable: {
        thread_id: "approval-rejection-test",
      },
    };

    const pausedResult = await approvalTestGraph.invoke(
      initialState,
      config,
    );

    expect(pausedResult.status).toBe("awaiting_approval");
    expect(executeAgentToolMock).not.toHaveBeenCalled();

    const rejectedResult = await approvalTestGraph.invoke(
      new Command({
        resume: { approved: false },
      }),
      config,
    );

    expect(rejectedResult.status).toBe("cancelled");
    expect(executeAgentToolMock).not.toHaveBeenCalled();
  });

    it("should execute a real customer search tool through the graph", async () => {
    const workspaceId = "11111111-1111-4111-8111-111111111111";
    const customerId = "22222222-2222-4222-8222-222222222222";
    const createdAt = new Date("2026-12-03T10:00:00.000Z");

    plannerInvokeMock.mockResolvedValueOnce({
      text: JSON.stringify({
        objective: "Find a customer named Acme",
        steps: [
          {
            id: "step-1",
            description: "Search customers by name.",
            dependsOn: [],
            requiredTools: ["customer_search"],
          },
        ],
        requiresClarification: false,
        clarificationQuestion: null,
      }),
    });

    invokeMock.mockResolvedValueOnce(
      new AIMessage({
        content: "",
        tool_calls: [
          {
            id: "customer-search-1",
            name: "customer_search",
            args: {
              workspaceId,
              name: "Acme",
              limit: 10,
              offset: 0,
            },
            type: "tool_call",
          },
        ],
      }),
    );

    executeAgentToolMock.mockResolvedValueOnce({
      toolCallId: "customer-search-1",
      toolName: "customer_search",
      success: true,
      result: {
        customers: [
          {
            id: customerId,
            name: "Acme Ltd",
            email: "contact@acme.test",
            phone: null,
            company: "Acme Ltd",
            notes: null,
            createdAt,
          },
        ],
        count: 1,
        limit: 10,
        offset: 0,
      },
    });

    const result = await basicAgentGraph.invoke(initialState);

    expect(result.status).toBe("completed");

    expect(executeAgentToolMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "customer_search",
        arguments: expect.objectContaining({
          workspaceId,
          name: "Acme",
        }),
      }),
      expect.objectContaining({
        userId: "test-user",
        conversationId: "test-conversation",
      }),
      expect.any(Object),
    );

    expect(result.toolResults).toContainEqual(
      expect.objectContaining({
        toolName: "customer_search",
        success: true,
        result: expect.objectContaining({
          count: 1,
          customers: expect.arrayContaining([
            expect.objectContaining({
              id: customerId,
              name: "Acme Ltd",
            }),
          ]),
        }),
      }),
    );

    expect(result.completedStepIds).toContain("step-1");
  });

    it("should generate structured customer analysis through the graph", async () => {
    const analysis = {
      summary: "Acme Ltd is a business customer with a potential need for ecommerce solutions.",
      customerNeeds: ["Ecommerce platform support"],
      opportunities: ["Discuss an ecommerce solution"],
      engagementStrategy: "Arrange an introductory discussion.",
      recommendedActions: [
        {
          action: "Schedule an introductory call",
          priority: "high" as const,
          reason: "Understand the customer's ecommerce requirements.",
        },
      ],
      confidence: "medium" as const,
    };

    plannerInvokeMock.mockResolvedValueOnce({
      text: JSON.stringify({
        objective: "Analyze the Acme customer",
        steps: [
          {
            id: "step-1",
            description: "Generate structured customer insights.",
            dependsOn: [],
            requiredTools: ["customer_analyzer"],
          },
        ],
        requiresClarification: false,
        clarificationQuestion: null,
      }),
    });

    invokeMock.mockResolvedValueOnce(
      new AIMessage({
        content: "",
        tool_calls: [
          {
            id: "customer-analysis-1",
            name: "customer_analyzer",
            args: {
              name: "Acme Ltd",
              email: "contact@acme.test",
              company: "Acme Ltd",
              notes: "Interested in ecommerce solutions.",
            },
            type: "tool_call",
          },
        ],
      }),
    );

    executeAgentToolMock.mockResolvedValueOnce({
      toolCallId: "customer-analysis-1",
      toolName: "customer_analyzer",
      success: true,
      result: analysis,
    });

    const result = await basicAgentGraph.invoke(initialState);

    expect(result.status).toBe("completed");

    expect(executeAgentToolMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "customer_analyzer",
        arguments: expect.objectContaining({
          name: "Acme Ltd",
          company: "Acme Ltd",
        }),
      }),
      expect.objectContaining({
        userId: "test-user",
        conversationId: "test-conversation",
      }),
      expect.any(Object),
    );

    expect(result.toolResults).toContainEqual(
      expect.objectContaining({
        toolName: "customer_analyzer",
        success: true,
        result: expect.objectContaining({
          summary: analysis.summary,
          customerNeeds: analysis.customerNeeds,
          opportunities: analysis.opportunities,
          recommendedActions: analysis.recommendedActions,
          confidence: "medium",
        }),
      }),
    );

    expect(result.completedStepIds).toContain("step-1");
  });

    it("should generate business email content through the graph", async () => {
    const email = {
      subject: "Discussing Your Ecommerce Requirements",
      body: "Hello Alex,\n\nI would be happy to discuss your ecommerce requirements and explore how we can help.\n\nBest regards",
      tone: "professional" as const,
    };

    plannerInvokeMock.mockResolvedValueOnce({
      text: JSON.stringify({
        objective: "Generate a follow-up email",
        steps: [
          {
            id: "step-1",
            description: "Generate a professional customer email.",
            dependsOn: [],
            requiredTools: ["email_generator"],
          },
        ],
        requiresClarification: false,
        clarificationQuestion: null,
      }),
    });

    invokeMock.mockResolvedValueOnce(
      new AIMessage({
        content: "",
        tool_calls: [
          {
            id: "email-generation-1",
            name: "email_generator",
            args: {
              recipientName: "Alex",
              recipientEmail: "alex@example.com",
              company: "Acme Ltd",
              purpose: "Follow up about ecommerce requirements",
              context: "The customer is interested in ecommerce solutions.",
              tone: "professional",
            },
            type: "tool_call",
          },
        ],
      }),
    );

    executeAgentToolMock.mockResolvedValueOnce({
      toolCallId: "email-generation-1",
      toolName: "email_generator",
      success: true,
      result: email,
    });

    const result = await basicAgentGraph.invoke(initialState);

    expect(result.status).toBe("completed");

    expect(executeAgentToolMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "email_generator",
        arguments: expect.objectContaining({
          recipientName: "Alex",
          purpose: "Follow up about ecommerce requirements",
          tone: "professional",
        }),
      }),
      expect.objectContaining({
        userId: "test-user",
        conversationId: "test-conversation",
      }),
      expect.any(Object),
    );

    expect(result.toolResults).toContainEqual(
      expect.objectContaining({
        toolName: "email_generator",
        success: true,
        result: expect.objectContaining({
          subject: email.subject,
          body: email.body,
          tone: "professional",
        }),
      }),
    );

    expect(result.completedStepIds).toContain("step-1");
  });

    it("should create a follow-up task after approval", async () => {
    const task = {
      id: "33333333-3333-4333-8333-333333333333",
      workspaceId: "11111111-1111-4111-8111-111111111111",
      customerId: "22222222-2222-4222-8222-222222222222",
      title: "Follow up with Acme Ltd",
      description: "Schedule an introductory ecommerce discussion.",
      priority: "high" as const,
      status: "pending" as const,
      dueAt: null,
      createdAt: new Date(),
    };

    plannerInvokeMock.mockResolvedValueOnce({
      text: JSON.stringify({
        objective: "Create a follow-up task for Acme",
        steps: [
          {
            id: "step-1",
            description: "Create the follow-up task.",
            dependsOn: [],
            requiredTools: ["task_creator"],
          },
        ],
        requiresClarification: false,
        clarificationQuestion: null,
      }),
    });

    invokeMock.mockResolvedValueOnce(
      new AIMessage({
        content: "",
        tool_calls: [
          {
            id: "task-creation-1",
            name: "task_creator",
            args: {
              workspaceId: task.workspaceId,
              customerId: task.customerId,
              title: task.title,
              description: task.description,
              priority: "high",
            },
            type: "tool_call",
          },
        ],
      }),
    );

    const pausedResult = await approvalTestGraph.invoke(initialState, {
      configurable: { thread_id: "task-approval-test" },
    });

    expect(pausedResult.status).toBe("awaiting_approval");
    expect(pausedResult.pendingApprovalId).toBe("approval-1");

    expect(createToolApprovalMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "task-creation-1",
        name: "task_creator",
        arguments: expect.objectContaining({
          title: task.title,
          priority: "high",
        }),
      }),
      expect.objectContaining({
        name: "task_creator",
        requiresApproval: true,
      }),
      expect.objectContaining({
        userId: "test-user",
        conversationId: "test-conversation",
        threadId: "task-approval-test",
      }),
    );

    executeAgentToolMock.mockResolvedValueOnce({
      toolCallId: "task-creation-1",
      toolName: "task_creator",
      success: true,
      result: task,
    });

    const resumedResult = await approvalTestGraph.invoke(
      new Command({ resume: { approved: true } }),
      { configurable: { thread_id: "task-approval-test" } },
    );

    expect(resumedResult.status).toBe("completed");

    expect(executeAgentToolMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "task_creator",
        arguments: expect.objectContaining({
          workspaceId: task.workspaceId,
          customerId: task.customerId,
          title: task.title,
          priority: "high",
        }),
      }),
      expect.objectContaining({
        userId: "test-user",
        conversationId: "test-conversation",
      }),
      expect.any(Object),
    );

    expect(resumedResult.toolResults).toContainEqual(
      expect.objectContaining({
        toolName: "task_creator",
        success: true,
        result: expect.objectContaining({
          id: task.id,
          title: task.title,
          priority: "high",
          status: "pending",
        }),
      }),
    );

    expect(resumedResult.completedStepIds).toContain("step-1");
  });

    it("should execute multiple tools in the planned order", async () => {
    const workspaceId = "11111111-1111-4111-8111-111111111111";
    const customerId = "22222222-2222-4222-8222-222222222222";

    const analysis = {
      summary: "Acme Ltd may benefit from ecommerce solutions.",
      customerNeeds: ["Ecommerce platform support"],
      opportunities: ["Discuss ecommerce solutions"],
      engagementStrategy: "Arrange an introductory discussion.",
      recommendedActions: [
        {
          action: "Schedule an introductory call",
          priority: "high" as const,
          reason: "Understand customer requirements.",
        },
      ],
      confidence: "medium" as const,
    };

    // Plan customer search first, then analyze the customer.
    plannerInvokeMock.mockResolvedValueOnce({
      text: JSON.stringify({
        objective: "Find and analyze Acme Ltd",
        steps: [
          {
            id: "step-1",
            description: "Find Acme Ltd.",
            dependsOn: [],
            requiredTools: ["customer_search"],
          },
          {
            id: "step-2",
            description: "Analyze the customer found in the previous step.",
            dependsOn: ["step-1"],
            requiredTools: ["customer_analyzer"],
          },
        ],
        requiresClarification: false,
        clarificationQuestion: null,
      }),
    });

    invokeMock
      .mockResolvedValueOnce(
        new AIMessage({
          content: "",
          tool_calls: [
            {
              id: "multi-search-1",
              name: "customer_search",
              args: {
                workspaceId,
                name: "Acme",
                limit: 10,
                offset: 0,
              },
              type: "tool_call",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        new AIMessage({
          content: "",
          tool_calls: [
            {
              id: "multi-analysis-1",
              name: "customer_analyzer",
              args: {
                name: "Acme Ltd",
                company: "Acme Ltd",
              },
              type: "tool_call",
            },
          ],
        }),
      );

    executeAgentToolMock
      .mockResolvedValueOnce({
        toolCallId: "multi-search-1",
        toolName: "customer_search",
        success: true,
        result: {
          customers: [
            {
              id: customerId,
              name: "Acme Ltd",
              email: "contact@acme.test",
              phone: null,
              company: "Acme Ltd",
              notes: null,
              createdAt: new Date(),
            },
          ],
          count: 1,
          limit: 10,
          offset: 0,
        },
      })
      .mockResolvedValueOnce({
        toolCallId: "multi-analysis-1",
        toolName: "customer_analyzer",
        success: true,
        result: analysis,
      });

    const result = await basicAgentGraph.invoke(initialState);

    expect(result.status).toBe("completed");
    expect(executeAgentToolMock).toHaveBeenCalledTimes(2);

    // Verify the tools executed in the exact planned order.
    expect(executeAgentToolMock.mock.calls[0][0].name).toBe(
      "customer_search",
    );
    expect(executeAgentToolMock.mock.calls[1][0].name).toBe(
      "customer_analyzer",
    );

    expect(result.completedStepIds).toEqual(["step-1", "step-2"]);

    expect(result.toolResults).toHaveLength(2);
    expect(result.toolResults[0]).toEqual(
      expect.objectContaining({
        toolName: "customer_search",
        success: true,
      }),
    );
    expect(result.toolResults[1]).toEqual(
      expect.objectContaining({
        toolName: "customer_analyzer",
        success: true,
      }),
    );
  });
    it("should report incomplete execution when a required tool is not called", async () => {
    plannerInvokeMock.mockResolvedValueOnce({
      text: JSON.stringify({
        objective: "Find a customer",
        steps: [
          {
            id: "step-1",
            description: "Search for a customer.",
            dependsOn: [],
            requiredTools: ["customer_search"],
          },
        ],
        requiresClarification: false,
        clarificationQuestion: null,
      }),
    });

    // Gemini responds without calling the required customer search tool.
    invokeMock.mockResolvedValueOnce(
      new AIMessage({
        content: "I could not complete the customer search.",
      }),
    );

    const result = await basicAgentGraph.invoke(initialState);

    expect(result.status).toBe("failed");
    expect(result.completedStepIds).not.toContain("step-1");
    expect(executeAgentToolMock).not.toHaveBeenCalled();

    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: "RESULT_VERIFICATION_FAILED",
        recoverable: false,
      }),
    );

    // The final response must contain the verification summary,
    // not Gemini's unsupported claim of successful execution.
    expect(result.finalResponse).toBeTruthy();
    expect(result.finalResponse).not.toBe(
      "I could not complete the customer search.",
    );
  });
});