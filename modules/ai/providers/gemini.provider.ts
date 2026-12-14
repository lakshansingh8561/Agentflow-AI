
/**
 * AgentFlow Gemini AI Provider
 *
 * Handles communication with Google's Gemini API.
 * Supports normal text generation and structured JSON output.
 */

import "server-only";

import { GoogleGenAI } from "@google/genai";
import { aiConfig } from "@/modules/ai/config/ai.config";
import { getGeminiModel } from "@/modules/ai/config/gemini-model.config";
import type {
  AIProvider,
  AIRequest,
  AIResponse,
} from "@/modules/ai/types/ai.types";

/**
 * Load Gemini configuration from environment variables.
 */
const apiKey = process.env.GEMINI_API_KEY;
const model = getGeminiModel(process.env.GEMINI_MODEL);

/**
 * Validate required environment configuration.
 */
if (!apiKey) {
  throw new Error("GEMINI_API_KEY is missing from environment variables.");
}

if (
  !aiConfig.supportedModels.includes(
    model as (typeof aiConfig.supportedModels)[number],
  )
) {
  throw new Error(
    `Unsupported Gemini model: ${model}. Supported models: ${aiConfig.supportedModels.join(", ")}`,
  );
}

/**
 * Initialize the Gemini client.
 */
const geminiClient = new GoogleGenAI({
  apiKey,
  httpOptions: {
    timeout: 30000,
  },
});

/**
 * Gemini provider implementation.
 */
export const geminiProvider: AIProvider = {
  /**
   * Generates a response using the configured Gemini model.
   *
   * Supports:
   * - Normal text generation (default).
   * - JSON generation with an optional JSON Schema.
   */
  async generate(request: AIRequest): Promise<AIResponse> {
    const response = await geminiClient.interactions.create({
      model,
      input: request.prompt,

      /**
       * Apply a custom system instruction when provided.
       */
      ...(request.systemInstruction && {
        system_instruction: request.systemInstruction,
      }),

      /**
       * Enable structured JSON output only when requested.
       *
       * response_format belongs at the top level of the
       * interactions.create() request, not generation_config.
       */
      ...(request.responseFormat === "json" && {
        response_format: {
          type: "text" as const,
          mime_type: "application/json" as const,

          /**
           * Apply the optional JSON Schema when supplied.
           */
          ...(request.responseSchema && {
            schema: request.responseSchema,
          }),
        },
      }),

      /**
       * Configure generation parameters independently
       * from the response format.
       */
      generation_config: {
        ...(request.temperature !== undefined && {
          temperature: request.temperature,
        }),
        ...(request.maxOutputTokens !== undefined && {
          max_output_tokens: request.maxOutputTokens,
        }),
      },
    });

    /**
     * Return the standardized AgentFlow AI response.
     */
    return {
      content: response.output_text ?? "",
      model,
      provider: "gemini",
    };
  },

  /**
   * Streams generated text from Gemini in incremental chunks.
   */
  async *generateStream(
    request: AIRequest,
  ): AsyncIterable<string> {
    const stream = await geminiClient.interactions.create({
      model,
      input: request.prompt,
      stream: true,

      ...(request.systemInstruction && {
        system_instruction: request.systemInstruction,
      }),

      ...(request.responseFormat === "json" && {
        response_format: {
          type: "text" as const,
          mime_type: "application/json" as const,
          ...(request.responseSchema && {
            schema: request.responseSchema,
          }),
        },
      }),

      generation_config: {
        ...(request.temperature !== undefined && {
          temperature: request.temperature,
        }),
        ...(request.maxOutputTokens !== undefined && {
          max_output_tokens: request.maxOutputTokens,
        }),
      },
    });

    for await (const event of stream) {
      if (
        event.event_type === "step.delta" &&
        event.delta.type === "text"
      ) {
        yield event.delta.text;
      }
    }
  },
};
