
import { describe, expect, it } from "vitest";
import type { TaskPlan } from "@/modules/agents/schemas/task-plan.schema";
import type {
  AgentToolCall,
  AgentToolResult,
} from "@/modules/agents/types/agent.types";
import {
  classifyToolFailure,
  verifyAgentResults,
} from "./result-verification.service";

const plan: TaskPlan = {
  objective: "Find a customer and prepare an email.",
  requiresClarification: false,
  clarificationQuestion: null,
  steps: [
    {
      id: "step-1",
      description: "Find the customer.",
      dependsOn: [],
      requiredTools: ["customer_search"],
    },
    {
      id: "step-2",
      description: "Prepare the email.",
      dependsOn: ["step-1"],
      requiredTools: ["email_generator"],
    },
  ],
};

const toolCalls: AgentToolCall[] = [
  {
    id: "call-1",
    name: "customer_search",
    arguments: {},
  },
  {
    id: "call-2",
    name: "email_generator",
    arguments: {},
  },
];

const successfulResults: AgentToolResult[] = [
  {
    toolCallId: "call-1",
    toolName: "customer_search",
    success: true,
    result: { customers: [{ id: "customer-1" }] },
  },
  {
    toolCallId: "call-2",
    toolName: "email_generator",
    success: true,
    result: { subject: "Follow-up", body: "Hello" },
  },
];

describe("Result Verification Service", () => {
  it("should verify a fully completed execution", () => {
    const result = verifyAgentResults({
      plan,
      toolCalls,
      plannedToolExecutions: [
        { stepId: "step-1", toolCallId: "call-1" },
        { stepId: "step-2", toolCallId: "call-2" },
      ],
      toolResults: successfulResults,
      errors: [],
      completedStepIds: ["step-1", "step-2"],
    });

    expect(result.status).toBe("verified");
    expect(result.isVerified).toBe(true);
    expect(result.incompleteStepIds).toHaveLength(0);
    expect(result.executionSummary).toContain("Execution verified");
  });

    it("should not allow executions assigned to one step to satisfy another step", () => {
    const result = verifyAgentResults({
      plan: {
        objective: "Search for customers in two steps.",
        requiresClarification: false,
        clarificationQuestion: null,
        steps: [
          {
            id: "step-1",
            description: "Perform the first customer search.",
            dependsOn: [],
            requiredTools: ["customer_search"],
          },
          {
            id: "step-2",
            description: "Perform the second customer search.",
            dependsOn: ["step-1"],
            requiredTools: ["customer_search"],
          },
        ],
      },
      toolCalls: [
        {
          id: "call-1",
          name: "customer_search",
          arguments: {},
        },
        {
          id: "call-2",
          name: "customer_search",
          arguments: {},
        },
      ],
      plannedToolExecutions: [
        { stepId: "step-1", toolCallId: "call-1" },
        { stepId: "step-1", toolCallId: "call-2" },
      ],
      toolResults: [
        {
          toolCallId: "call-1",
          toolName: "customer_search",
          success: true,
          result: { customers: [] },
        },
        {
          toolCallId: "call-2",
          toolName: "customer_search",
          success: true,
          result: { customers: [] },
        },
      ],
      errors: [],
      completedStepIds: ["step-1", "step-2"],
    });

    expect(result.status).toBe("failed");
    expect(result.isVerified).toBe(false);
    expect(result.verificationErrors).toContain(
      'Plan step "step-2" requires 1 successful "customer_search" execution(s), but only 0 were received.',
    );
  });

  it("should detect missing tool results", () => {
    const result = verifyAgentResults({
      plan,
      toolCalls,
      plannedToolExecutions: [],
      toolResults: [successfulResults[0]],
      errors: [],
      completedStepIds: ["step-1"],
    });

    expect(result.isVerified).toBe(false);
    expect(result.missingToolCallIds).toContain("call-2");
  });

  it("should detect failed tool execution", () => {
    const failedResult: AgentToolResult = {
      toolCallId: "call-2",
      toolName: "email_generator",
      success: false,
      error: "Tool execution failed.",
    };

    const result = verifyAgentResults({
      plan,
      toolCalls,
      plannedToolExecutions: [],
      toolResults: [successfulResults[0], failedResult],
      errors: [],
      completedStepIds: ["step-1"],
    });

    expect(result.status).toBe("failed");
    expect(result.failedToolCallIds).toContain("call-2");
  });

  it("should detect incomplete plan steps", () => {
    const result = verifyAgentResults({
      plan,
      toolCalls: [],
      plannedToolExecutions: [],
      toolResults: [],
      errors: [],
      completedStepIds: ["step-1"],
    });

    expect(result.incompleteStepIds).toContain("step-2");
    expect(result.isVerified).toBe(false);
  });

  it("should detect invalid plan dependencies", () => {
    const invalidPlan: TaskPlan = {
      ...plan,
      steps: [
        {
          ...plan.steps[0],
          dependsOn: ["missing-step"],
        },
      ],
    };

    const result = verifyAgentResults({
      plan: invalidPlan,
      toolCalls: [],
      plannedToolExecutions: [],
      toolResults: [],
      errors: [],
      completedStepIds: [],
    });

    expect(result.status).toBe("invalid_plan");
    expect(result.isVerified).toBe(false);
  });

  it("should detect unexpected tool results", () => {
    const result = verifyAgentResults({
      plan,
      toolCalls,
      plannedToolExecutions: [],
      toolResults: [
        {
          toolCallId: "unknown-call",
          toolName: "unknown_tool",
          success: true,
        },
      ],
      errors: [],
      completedStepIds: [],
    });

    expect(result.verificationErrors).toContain(
      "Unexpected result received for tool call: unknown-call",
    );
  });

  it("should classify retryable timeout failures", () => {
    expect(
      classifyToolFailure("Tool execution exceeded the 30000ms timeout."),
    ).toBe("timeout");
  });

  it("should classify temporary service failures", () => {
    expect(
      classifyToolFailure("Service temporarily unavailable (503)."),
    ).toBe("transient");
  });

  it("should not classify authorization failures as retryable", () => {
    expect(
      classifyToolFailure("User is not authorized."),
    ).toBe("unauthorized");
  });

  it("should not classify approval failures as retryable", () => {
    expect(
      classifyToolFailure("Tool requires human approval."),
    ).toBe("approval_required");
  });

  it("should not classify invalid arguments as retryable", () => {
    expect(
      classifyToolFailure("Invalid tool arguments."),
    ).toBe("invalid_arguments");
  });

  it("should detect duplicate result records", () => {
    const result = verifyAgentResults({
      plan,
      toolCalls,
      plannedToolExecutions: [],
      toolResults: [
        successfulResults[0],
        successfulResults[0],
        successfulResults[1],
      ],
      errors: [],
      completedStepIds: ["step-1", "step-2"],
    });

    expect(result.isVerified).toBe(false);
    expect(result.verificationErrors).toContain(
      "Duplicate result received for tool call: call-1",
    );
  });

  it("should not verify a plan with no available plan data", () => {
    const result = verifyAgentResults({
      plan: null,
      toolCalls: [],
      plannedToolExecutions: [],
      toolResults: [],
      errors: [],
      completedStepIds: [],
    });

    expect(result.status).toBe("invalid_plan");
    expect(result.isVerified).toBe(false);
  });
});
