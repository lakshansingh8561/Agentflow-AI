
import { beforeEach, describe, expect, it, vi } from "vitest";

const { invokeMock } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
}));

vi.mock("@/modules/agents/providers/gemini-chat.model", () => ({
  geminiChatModel: {
    invoke: invokeMock,
  },
}));

import { createTaskPlan } from "./task-planner.service";

describe("Task Planner Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should generate and validate a structured task plan", async () => {
    invokeMock.mockResolvedValueOnce({
      text: JSON.stringify({
        objective: "Prepare a follow-up email for Rahul.",
        steps: [
          {
            id: "step-1",
            description: "Search for Rahul in customer records.",
            dependsOn: [],
            requiredTools: ["search_customers"],
          },
          {
            id: "step-2",
            description: "Retrieve Rahul's authorized information.",
            dependsOn: ["step-1"],
            requiredTools: ["get_customer"],
          },
          {
            id: "step-3",
            description: "Analyze customer information.",
            dependsOn: ["step-2"],
            requiredTools: [],
          },
        ],
        requiresClarification: false,
        clarificationQuestion: null,
      }),
    });

    const result = await createTaskPlan(
        "Find customer Rahul and prepare a follow-up email.",
        ["search_customers", "get_customer"],
    );

    expect(result.objective).toBe(
      "Prepare a follow-up email for Rahul.",
    );
    expect(result.steps).toHaveLength(3);
    expect(result.steps[1].dependsOn).toContain("step-1");
    expect(invokeMock).toHaveBeenCalledOnce();
  });

    it("should reject tools that are not available", async () => {
    invokeMock.mockResolvedValueOnce({
      text: JSON.stringify({
        objective: "Find customer Rahul.",
        steps: [
          {
            id: "step-1",
            description: "Search for Rahul in customer records.",
            dependsOn: [],
            requiredTools: ["search_customers"],
          },
        ],
        requiresClarification: false,
        clarificationQuestion: null,
      }),
    });

    await expect(
      createTaskPlan("Find customer Rahul."),
    ).rejects.toThrow(
      "The AI planner selected unavailable tools: search_customers",
    );
  });
  
  it("should reject an empty user instruction", async () => {
    await expect(createTaskPlan("   ")).rejects.toThrow(
      "A user instruction is required to create a task plan.",
    );

    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("should reject invalid JSON from Gemini", async () => {
    invokeMock.mockResolvedValueOnce({
      text: "This is not valid JSON",
    });

    await expect(
      createTaskPlan("Prepare a follow-up email."),
    ).rejects.toThrow("The AI planner returned invalid JSON.");
  });

  it("should reject a response that does not match the plan schema", async () => {
    invokeMock.mockResolvedValueOnce({
      text: JSON.stringify({
        objective: "Prepare a follow-up email.",
        steps: [
          {
            id: "step-1",
            description: "",
            dependsOn: [],
            requiredTools: [],
          },
        ],
        requiresClarification: false,
        clarificationQuestion: null,
      }),
    });

    await expect(
      createTaskPlan("Prepare a follow-up email."),
    ).rejects.toThrow("The AI planner returned an invalid task plan");
  });

    it("should return a clarification question when essential information is missing", async () => {
    invokeMock.mockResolvedValueOnce({
      text: JSON.stringify({
        objective: "Prepare and send an email.",
        steps: [],
        requiresClarification: true,
        clarificationQuestion: "Who should receive the email?",
      }),
    });

    const result = await createTaskPlan("Prepare and send an email.");

    expect(result.requiresClarification).toBe(true);
    expect(result.clarificationQuestion).toBe(
      "Who should receive the email?",
    );
    expect(result.steps).toHaveLength(0);
  });

   it("should reject executable steps when clarification is required", async () => {
    invokeMock.mockResolvedValueOnce({
      text: JSON.stringify({
        objective: "Prepare and send an email.",
        steps: [
          {
            id: "step-1",
            description: "Send the email.",
            dependsOn: [],
            requiredTools: [],
          },
        ],
        requiresClarification: true,
        clarificationQuestion: "Who should receive the email?",
      }),
    });

    await expect(
      createTaskPlan("Prepare and send an email."),
    ).rejects.toThrow("The AI planner returned an invalid task plan");
  });
  
  it("should reject an empty Gemini response", async () => {
    invokeMock.mockResolvedValueOnce({
      text: "   ",
    });

    await expect(
      createTaskPlan("Prepare a follow-up email."),
    ).rejects.toThrow("The AI planner returned an empty response.");
  });
});
