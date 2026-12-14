
import type { TaskPlan } from "@/modules/agents/schemas/task-plan.schema";

/**
 * Validates dependency relationships between task plan steps.
 *
 * Ensures that every dependency references a valid step
 * and that the execution graph contains no circular dependencies.
 */
export function validateTaskPlanDependencies(
  plan: TaskPlan,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const stepIds = new Set<string>();

  // Check for duplicate step IDs.
  for (const step of plan.steps) {
    if (stepIds.has(step.id)) {
      errors.push(`Duplicate step ID: ${step.id}`);
    }

    stepIds.add(step.id);
  }

  // Check that every dependency references an existing step.
  for (const step of plan.steps) {
    for (const dependencyId of step.dependsOn) {
      if (dependencyId === step.id) {
        errors.push(`Step ${step.id} cannot depend on itself.`);
        continue;
      }

      if (!stepIds.has(dependencyId)) {
        errors.push(
          `Step ${step.id} references unknown dependency: ${dependencyId}`,
        );
      }
    }
  }

  // Build a lookup for dependency traversal.
  const stepsById = new Map(
    plan.steps.map((step) => [step.id, step]),
  );

  const visited = new Set<string>();
  const visiting = new Set<string>();

  /**
   * Uses depth-first search to detect circular dependencies.
   */
  function hasCycle(stepId: string): boolean {
    if (visiting.has(stepId)) {
      return true;
    }

    if (visited.has(stepId)) {
      return false;
    }

    const step = stepsById.get(stepId);

    if (!step) {
      return false;
    }

    visiting.add(stepId);

    for (const dependencyId of step.dependsOn) {
      if (stepsById.has(dependencyId) && hasCycle(dependencyId)) {
        return true;
      }
    }

    visiting.delete(stepId);
    visited.add(stepId);

    return false;
  }

  // Check every step for circular dependency paths.
  for (const step of plan.steps) {
    if (hasCycle(step.id)) {
      errors.push(
        `Circular dependency detected involving step: ${step.id}`,
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
