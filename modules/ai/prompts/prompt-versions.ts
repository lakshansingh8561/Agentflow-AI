
/**
 * AgentFlow AI Prompt Version Management
 *
 * This file stores versioned prompt definitions.
 *
 * Each prompt can have multiple versions. This makes it possible
 * to improve prompts over time without losing previous revisions.
 */

/**
 * Defines the structure of a versioned prompt.
 */
export interface PromptVersion {
  /** Unique prompt identifier. */
  name: string;

  /** Version number of this prompt. */
  version: number;

  /** Actual prompt instructions. */
  content: string;

  /** Explains the purpose of this prompt version. */
  description: string;
}

/**
 * Stores all available prompt versions.
 *
 * The object key represents the prompt name.
 * Each array contains its available versions.
 *
 * New versions should be added rather than overwriting
 * existing versions when historical tracking is required.
 */
export const promptVersions: Record<string, PromptVersion[]> = {
  default: [
    {
      name: "default",
      version: 1,
      description: "Initial AgentFlow system prompt.",
      content: `
        You are AgentFlow AI, an intelligent business workflow assistant.

        Help users manage business workflows, solve problems, and make informed decisions.

        Be professional, accurate, practical, and concise.
        Never invent facts or claim an action was completed when it was not.
        Ask clarifying questions when essential information is missing.
        `,
    },
  ],
};

/**
 * Retrieves a specific prompt version or the latest available version.
 *
 * If version is provided, the matching version is returned.
 * If version is omitted, the most recently stored version is returned.
 *
 * @param name - Name of the prompt to retrieve.
 * @param version - Optional version number.
 * @returns The selected prompt version.
 *
 * @throws Error if the prompt or requested version does not exist.
 */
export function getPromptVersion(
  name: string,
  version?: number,
): PromptVersion {
  // Find all versions belonging to the requested prompt.
  const versions = promptVersions[name];

  // Ensure that the requested prompt exists.
  if (!versions || versions.length === 0) {
    throw new Error(`Prompt not found: ${name}`);
  }

  // Select the requested version or the latest stored version.
  const selectedVersion = version
    ? versions.find((item) => item.version === version)
    : versions[versions.length - 1];

  // Handle invalid version requests.
  if (!selectedVersion) {
    throw new Error(`Prompt version not found: ${name} v${version}`);
  }

  return selectedVersion;
}
