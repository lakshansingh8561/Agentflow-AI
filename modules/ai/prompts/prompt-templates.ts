
/**
 * AgentFlow AI Prompt Templates
 *
 * This file contains reusable prompt templates.
 * Templates allow different AI workflows to generate prompts
 * dynamically without repeating the same prompt structure.
 */

/**
 * Defines the supported values that can be inserted into templates.
 *
 * String and number values are supported.
 */
export interface PromptVariables {
  [key: string]: string | number;
}

/**
 * Replaces dynamic placeholders in a prompt template.
 *
 * Example:
 * Template: "Create a summary for {{businessName}}."
 * Variables: { businessName: "Genpire" }
 * Result: "Create a summary for Genpire."
 *
 * Throws an error if a required variable is missing.
 *
 * @param template - The original prompt containing placeholders.
 * @param variables - The values used to replace placeholders.
 * @returns The completed prompt string.
 */
export function buildPromptTemplate(
  template: string,
  variables: PromptVariables,
): string {
  // Find placeholders and replace them with their corresponding values.
  return template.replace(
    /{{\s*(\w+)\s*}}/g,
    (match, key: string) => {
      const value = variables[key];

      // Prevent incomplete prompts from being generated.
      if (value === undefined) {
        throw new Error(`Missing prompt variable: ${key}`);
      }

      // Convert numbers and strings into text.
      return String(value);
    },
  );
}

/**
 * Collection of reusable prompt templates.
 *
 * New templates can be added here as AgentFlow introduces
 * additional AI-powered business workflows.
 */
export const promptTemplates = {
  /**
   * Generates a professional business summary.
   *
   * Required variables:
   * - businessName
   * - industry
   * - description
   */
  businessSummary: `
    Create a business summary using the following information:

    Business Name: {{businessName}}
    Industry: {{industry}}
    Description: {{description}}

    Provide a clear and professional summary.
    `,
};
