
import { describe, expect, it } from "vitest";

import { validateTaskPlanDependencies } from "./task-plan-validator";
import type { TaskPlan } from "@/modules/agents/schemas/task-plan.schema";

const validPlan: TaskPlan = {
  objective: "Prepare a follow-up email.",
  requiresClarification: false,
  clarificationQuestion: null,
  steps: [
    {
      id: "step-1",
      description: "Find the customer.",
      dependsOn: [],
      requiredTools: ["search_customers"],
    },
    {
      id: "step-2",
      description: "Retrieve customer information.",
      dependsOn: ["step-1"],
      requiredTools: ["get_customer"],
    },
    {
      id: "step-3",
      description: "Prepare the follow-up email.",
      dependsOn: ["step-2"],
      requiredTools: [],
    },
  ],
};

describe("Task Plan Dependency Validator", () => {
  it("should accept a valid dependency structure", () => {
    const result = validateTaskPlanDependencies(validPlan);

    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("should reject duplicate step IDs", () => {
    const plan: TaskPlan = {
      ...validPlan,
      steps: [
        validPlan.steps[0],
        {
          ...validPlan.steps[1],
          id: "step-1",
        },
      ],
    };

    const result = validateTaskPlanDependencies(plan);

    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Duplicate step ID: step-1");
  });

  it("should reject unknown dependencies", () => {
    const plan: TaskPlan = {
      ...validPlan,
      steps: [
        {
          ...validPlan.steps[0],
          dependsOn: ["missing-step"],
        },
      ],
    };

    const result = validateTaskPlanDependencies(plan);

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Step step-1 references unknown dependency: missing-step",
    );
  });

  it("should reject self-dependencies", () => {
    const plan: TaskPlan = {
      ...validPlan,
      steps: [
        {
          ...validPlan.steps[0],
          dependsOn: ["step-1"],
        },
      ],
    };

    const result = validateTaskPlanDependencies(plan);

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Step step-1 cannot depend on itself.",
    );
  });

  it("should reject circular dependencies", () => {
    const plan: TaskPlan = {
      ...validPlan,
      steps: [
        {
          ...validPlan.steps[0],
          dependsOn: ["step-2"],
        },
        {
          ...validPlan.steps[1],
          dependsOn: ["step-1"],
        },
      ],
    };

    const result = validateTaskPlanDependencies(plan);

    expect(result.valid).toBe(false);
    expect(result.errors.some((error) =>
      error.includes("Circular dependency detected"),
    )).toBe(true);
  });
});
