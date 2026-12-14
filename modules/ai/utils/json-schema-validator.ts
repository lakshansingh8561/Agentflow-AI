
import Ajv from "ajv";

/**
 * Validates generated JSON content against a supplied JSON Schema.
 *
 * Returns the parsed JSON when valid and throws an error
 * when parsing or schema validation fails.
 */
export function validateJsonOutput(
  content: string,
  schema: Record<string, unknown>,
): unknown {
  let parsedOutput: unknown;

  // Parse the generated JSON string.
  try {
    parsedOutput = JSON.parse(content);
  } catch {
    throw new Error("The AI provider returned invalid JSON.");
  }

  // Compile and validate the supplied JSON Schema.
  try {
    const ajv = new Ajv({
      allErrors: true,
      strict: false,
    });

    const validate = ajv.compile(schema);

    if (!validate(parsedOutput)) {
      const details = ajv.errorsText(validate.errors, {
        separator: "; ",
      });

      throw new Error(
        `AI response does not match the requested JSON Schema: ${details}`,
      );
    }
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }

    throw new Error("Unable to validate the generated JSON response.");
  }

  return parsedOutput;
}
