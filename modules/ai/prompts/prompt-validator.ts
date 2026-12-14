
/**
 * Describes the result returned after validating a prompt template.
 *
 * valid: Indicates whether all required variables are provided.
 * missingVariables: Contains names of variables that are missing or empty.
 */
export interface PromptValidationResult {
  valid: boolean;
  missingVariables: string[];
}

/**
 * Checks whether all dynamic variables required by a prompt template
 * have been supplied.
 *
 * Example template:
 * "Create a summary for {{businessName}} in {{industry}}."
 *
 * Example variables:
 * { businessName: "Genpire", industry: "E-commerce" }
 *
 * @param template - The prompt template containing {{variable}} placeholders.
 * @param variables - The values supplied for those placeholders.
 * @returns Validation status and a list of missing variable names.
 */
export function validatePromptTemplate(
  template: string,
  variables: Record<string, string | number>,
): PromptValidationResult {
  // Find every dynamic placeholder in the template.
  const matches = template.match(/{{\s*(\w+)\s*}}/g) ?? [];

  // Extract variable names and remove duplicates.
  const requiredVariables = [
    ...new Set(
      matches.map((match) =>
        match.replace(/{{\s*|\s*}}/g, ""),
      ),
    ),
  ];

  // Identify variables that were not provided or contain empty strings.
  const missingVariables = requiredVariables.filter((key) => {
    const value = variables[key];

    return (
      value === undefined ||
      (typeof value === "string" && value.trim() === "")
    );
  });

  // Return a structured result for the prompt management system.
  return {
    valid: missingVariables.length === 0,
    missingVariables,
  };
}
