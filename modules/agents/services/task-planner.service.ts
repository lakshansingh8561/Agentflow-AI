
import "server-only";

import { HumanMessage, SystemMessage } from "@langchain/core/messages";

import { geminiChatModel } from "@/modules/agents/providers/gemini-chat.model";
import { agentSystemInstructions } from "@/modules/agents/prompts/agent-instructions";
import { TaskPlanSchema, type TaskPlan } from "@/modules/agents/schemas/task-plan.schema";
import { validateTaskPlanDependencies } from "@/modules/agents/services/task-plan-validator";

/**
 * Instructions specifically for generating structured task plans.
 */
const plannerInstructions = `
    You are the task planner for AgentFlow AI.

    Convert the user's natural-language instruction into a structured execution plan.

    Rules:
    - Identify the user's primary objective.
    - Break the objective into clear, actionable steps.
    - Put steps in a logical execution order.
    - Identify dependencies using the IDs of prerequisite steps.
    - Identify the tools required for each step by their names.
    - Do not invent tools or claim that tools are available.
    - Identify information essential to completing the user's objective.
    - If essential information is missing, set requiresClarification to true.
    - Provide one clear, focused clarificationQuestion.
    - Do not invent missing customer details, recipients, dates, or permissions.
    - If clarification is required, do not generate execution steps that depend on the missing information.
    - If the request is sufficiently clear, set requiresClarification to false and clarificationQuestion to null.
    - Do not ask unnecessary questions when the requested task can proceed safely.
    - Return only valid JSON matching the requested schema.

    Required JSON structure:
    {
        "objective": "string",
        "steps": [
            {
                "id": "step-1",
                "description": "string",
                "dependsOn": [],
                "requiredTools": []
            }
        ],
        "requiresClarification": false,
        "clarificationQuestion": null
    }

    IMPORTANT PLANNING RULES:
      1. For every normal user request, generate at least one task step.
      2. Even when a request only requires general knowledge or an explanation, create at least one step with requiredTools as an empty array.
      3. Do not return an empty steps array unless requiresClarification is true.
      4. If requiresClarification is true, return steps as an empty array and provide a clarificationQuestion.
      5. Each step must describe a meaningful action needed to fulfill the user's request.
`;

/**
 * Generates a structured task plan from a user instruction.
 */
export async function createTaskPlan(
  userInstruction: string,
  availableTools: string[] = [],
): Promise<TaskPlan> {
  const instruction = userInstruction.trim();

  if (!instruction) {
    throw new Error("A user instruction is required to create a task plan.");
  }

  const response = await geminiChatModel.invoke([
    new SystemMessage(
      `${agentSystemInstructions}\n\n${plannerInstructions}

      Available tools:
      ${availableTools.length > 0 ? availableTools.join(", ") : "None"}

      Tool selection rules:
      - Only select tools from the available tools list.
      - Never invent or rename a tool.
      - If no available tool is suitable, use an empty requiredTools array.`,
    ),
    new HumanMessage(instruction),
  ]);

  const rawContent = response.text.trim();

  const content = rawContent
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  // Extract the JSON object if Gemini includes surrounding text.
  const jsonStart = content.indexOf("{");
  const jsonEnd = content.lastIndexOf("}");

  const jsonContent =
    jsonStart !== -1 && jsonEnd > jsonStart
      ? content.slice(jsonStart, jsonEnd + 1)
      : content;


  if (!content.trim()) {
    throw new Error("The AI planner returned an empty response.");
  }

  let parsedPlan: unknown;

  try {
    parsedPlan = JSON.parse(jsonContent);
  } catch {
    throw new Error("The AI planner returned invalid JSON.");
  }

  const validation = TaskPlanSchema.safeParse(parsedPlan);

    if (!validation.success) {
      const issues = validation.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; ");

      throw new Error(`The AI planner returned an invalid task plan: ${issues}`);
    }

    // Ensure every selected tool is actually available.
    const availableToolNames = new Set(availableTools);

    const unavailableTools = validation.data.steps.flatMap((step) =>
        step.requiredTools.filter((tool) => !availableToolNames.has(tool)),
    );

    if (unavailableTools.length > 0) {
        throw new Error(
            `The AI planner selected unavailable tools: ${[...new Set(unavailableTools)].join(", ")}`,
        );
    }

    // Validate dependency relationships before returning the plan.
    const dependencyValidation = validateTaskPlanDependencies(
        validation.data,
    );

    if (!dependencyValidation.valid) {
        throw new Error(
            `The AI planner returned invalid task dependencies: ${dependencyValidation.errors.join("; ")}`,
        );
    }

    return validation.data;
}
