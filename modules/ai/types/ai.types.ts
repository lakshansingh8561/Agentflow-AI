/**
 * AgentFlow AI Request and Response Types
 *
 * Defines the standard data contracts used between the API,
 * AI service, and AI providers.
 */

/**
 * Defines the input accepted by the centralized AI service.
 */

export interface AIContextMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AIRequest {
  /** Main user prompt or instruction. */
  prompt: string;

  /** Optional custom system instruction that overrides the default. */
  systemInstruction?: string;

  /** Name of the system prompt to use. Defaults to "default". */
  systemPromptName?: string;

  /** Optional system prompt version number. */
  systemPromptVersion?: number;

  /** Optional reusable prompt template name. */
  promptTemplateName?: string;

  /** Dynamic values used to populate the selected template. */
  promptVariables?: Record<string, string | number>;

  /** Controls response creativity. */
  temperature?: number;

  /** Maximum number of tokens generated in the response. */
  maxOutputTokens?: number;

  /** Selects normal text output or machine-readable JSON output. */
  responseFormat?: "text" | "json";

  /**
   * Optional JSON Schema describing the expected generated output.
   * Used only when responseFormat is set to "json".
   */
  responseSchema?: Record<string, unknown>;

  conversationHistory?: AIContextMessage[];
}

/**
 * Standard response returned by an AI provider.
 */
export interface AIResponse {
  /** Generated text returned by the AI model. */
  content: string;

  /** Name of the model used for generation. */
  model: string;

  /** Provider that generated the response. */
  provider: "gemini";

  /** Optional token usage information. */
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
}

/**
 * Contract that every AI provider must implement.
 *
 * This abstraction allows AgentFlow to support additional
 * AI providers without changing the service interface.
 */
export interface AIProvider {
  generate(request: AIRequest): Promise<AIResponse>;

  /**
   * Optionally streams generated text in incremental chunks.
   * Providers without streaming support can omit this method.
   */
  generateStream?(request: AIRequest): AsyncIterable<string>;
}