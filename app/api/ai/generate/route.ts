
/**
 * AgentFlow AI Generation API
 *
 * This route accepts AI generation requests from the frontend
 * and forwards validated requests to the centralized AI service.
 *
 * Responsibilities:
 * 1. Validate the incoming request body.
 * 2. Validate prompt and generation settings.
 * 3. Support system prompt names and versions.
 * 4. Support reusable prompt templates and dynamic variables.
 * 5. Support normal text and structured JSON output.
 * 6. Validate optional JSON response schemas.
 * 7. Return standardized success and error responses.
 */

import { NextRequest, NextResponse } from "next/server";

import {
  generateAIResponse,
  streamAIResponse,
} from "@/modules/ai/services/ai.service";
import { AIError } from "@/modules/ai/utils/ai-error";
import { verifySession } from "@/lib/security/session";
import {
  appendMessage,
  getRecentConversationMessages,
  createConversation
} from "@/modules/conversations/services/conversation.service";

/**
 * Checks whether a value is a plain object.
 *
 * This prevents arrays and null values from being treated
 * as valid request-body objects.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

/**
 * Returns a consistent HTTP 400 validation response.
 */
function badRequest(message: string) {
  return NextResponse.json(
    {
      success: false,
      error: message,
      code: "INVALID_REQUEST",
    },
    { status: 400 },
  );
}

/**
 * Handles AI generation requests.
 */
export async function POST(request: NextRequest) {
  let activeConversationId: string | undefined;

  try {
    // Parse the incoming JSON request body.
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return badRequest("The request body must contain valid JSON.");
    }

    // Ensure the request body is an object before reading its fields.
    if (!isRecord(body)) {
      return badRequest("The request body must be a JSON object.");
    }

    // Extract all supported AI generation and prompt-management fields.
    const {
      prompt,
      conversationId,
      retry,
      stream,
      systemInstruction,
      systemPromptName,
      systemPromptVersion,
      promptTemplateName,
      promptVariables,
      temperature,
      maxOutputTokens,
      responseFormat,
      responseSchema,
    } = body;

    if (
      conversationId !== undefined &&
      (
        typeof conversationId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(conversationId)
      )
    ) {
      return badRequest("Conversation ID must be a valid UUID.");
    }

    if (retry !== undefined && typeof retry !== "boolean") {
      return badRequest("Retry must be a boolean.");
    }

    // Streaming must be explicitly enabled with a boolean value.
    if (stream !== undefined && typeof stream !== "boolean") {
      return badRequest("Stream must be a boolean.");
    }

    // A normal prompt is required unless a reusable template is selected.
    const hasPrompt =
      typeof prompt === "string" && prompt.trim().length > 0;

    const hasTemplate =
      typeof promptTemplateName === "string" &&
      promptTemplateName.trim().length > 0;

    if (!hasPrompt && !hasTemplate) {
      return badRequest(
        "A valid prompt or prompt template name is required.",
      );
    }

    // Validate optional system instructions.
    if (
      systemInstruction !== undefined &&
      typeof systemInstruction !== "string"
    ) {
      return badRequest("System instruction must be a string.");
    }

    // Validate the system prompt name.
    if (
      systemPromptName !== undefined &&
      (typeof systemPromptName !== "string" ||
        !systemPromptName.trim())
    ) {
      return badRequest("System prompt name must be a non-empty string.");
    }

    // Validate the requested system prompt version.
    if (
      systemPromptVersion !== undefined &&
      (!Number.isInteger(systemPromptVersion) ||
        (systemPromptVersion as number) < 1)
    ) {
      return badRequest(
        "System prompt version must be a positive integer.",
      );
    }

    // Validate the reusable prompt template name.
    if (
      promptTemplateName !== undefined &&
      (typeof promptTemplateName !== "string" ||
        !promptTemplateName.trim())
    ) {
      return badRequest(
        "Prompt template name must be a non-empty string.",
      );
    }

    // Dynamic template variables must be an object containing
    // only string or finite number values.
    if (promptVariables !== undefined) {
      if (!isRecord(promptVariables)) {
        return badRequest("Prompt variables must be a JSON object.");
      }

      const hasInvalidVariable = Object.values(promptVariables).some(
        (value) =>
          typeof value !== "string" &&
          (typeof value !== "number" || !Number.isFinite(value)),
      );

      if (hasInvalidVariable) {
        return badRequest(
          "Prompt variable values must be strings or finite numbers.",
        );
      }
    }

    // Temperature must be a finite number between 0 and 2.
    if (
      temperature !== undefined &&
      (typeof temperature !== "number" ||
        !Number.isFinite(temperature) ||
        temperature < 0 ||
        temperature > 2)
    ) {
      return badRequest("Temperature must be a number between 0 and 2.");
    }

    // Maximum output tokens must be a positive integer.
    if (
      maxOutputTokens !== undefined &&
      (!Number.isInteger(maxOutputTokens) ||
        (maxOutputTokens as number) < 1)
    ) {
      return badRequest("Maximum output tokens must be a positive integer.");
    }

    // Only text and JSON response formats are supported.
    if (
      responseFormat !== undefined &&
      responseFormat !== "text" &&
      responseFormat !== "json"
    ) {
      return badRequest(
        'Response format must be either "text" or "json".',
      );
    }

    // A response schema must be a JSON object.
    if (
      responseSchema !== undefined &&
      !isRecord(responseSchema)
    ) {
      return badRequest("Response schema must be a JSON object.");
    }

    // A JSON Schema is meaningful only when JSON output is requested.
    if (
      responseSchema !== undefined &&
      responseFormat !== "json"
    ) {
      return badRequest(
        'Response schema can only be provided when responseFormat is "json".',
      );
    }

  // Authenticate the user and resolve the active conversation.
    let authenticatedUserId: string | null = null;
    activeConversationId =
        typeof conversationId === "string" ? conversationId : undefined;

    authenticatedUserId = await verifySession();

    if (activeConversationId && !authenticatedUserId) {
      return NextResponse.json(
        {
          success: false,
          error: "Authentication required.",
          code: "UNAUTHORIZED",
        },
        { status: 401 },
      );
    }

    // Automatically create a conversation for authenticated users
    // when the request does not contain an existing conversation ID.
    if (authenticatedUserId && !activeConversationId) {
      const model = process.env.GEMINI_MODEL;

      if (!model) {
        throw new AIError(
          "AI model configuration is missing.",
          "MODEL_CONFIGURATION_ERROR",
          500,
        );
      }

      const title = hasPrompt
        ? (prompt as string).trim().slice(0, 60)
        : "New Conversation";

      const conversation = await createConversation(
        authenticatedUserId,
        model,
        title,
      );

      activeConversationId = conversation.id;
    }

    // Load conversation history before saving the current message.
    let conversationHistory:
      | { role: "user" | "assistant"; content: string }[]
      | undefined;

    if (authenticatedUserId && activeConversationId) {
      const messages = await getRecentConversationMessages(
        authenticatedUserId,
        activeConversationId,
        20,
      );

      const userMessage = hasPrompt
        ? (prompt as string).trim()
        : `Template: ${promptTemplateName}\nVariables: ${JSON.stringify(promptVariables ?? {})}`;

      
      if (retry) {
        const lastMessage = messages[messages.length - 1];

        if (
          lastMessage &&
          lastMessage.role === "user" &&
          lastMessage.content === userMessage
        ) {
          // The user message is already persisted; don't save it twice.
          messages.pop();
        } else {
          // The original request may have failed before saving the user message.
          await appendMessage(
            authenticatedUserId,
            activeConversationId,
            {
              role: "user",
              content: userMessage,
            },
          );
        }
      } else {
        await appendMessage(
          authenticatedUserId,
          activeConversationId,
          {
            role: "user",
            content: userMessage,
          },
        );
      }

      conversationHistory = messages
        .filter(
          (message) =>
            message.role === "user" || message.role === "assistant",
        )
        .map((message) => ({
          role: message.role as "user" | "assistant",
          content: message.content,
        }));
    }
    // Send the validated request to the centralized AI service.
    const aiRequest = {
        prompt: prompt as string,
        systemInstruction,
        systemPromptName,
        systemPromptVersion: systemPromptVersion as number | undefined,
        promptTemplateName,
        promptVariables: promptVariables as Record<string, string | number> | undefined,
        temperature,
        maxOutputTokens: maxOutputTokens as number | undefined,
        responseFormat: (responseFormat ?? "text") as "text" | "json",
        responseSchema,
        conversationHistory,
      };

        // Return incremental AI output when streaming is requested.
    if (stream === true) {
      const encoder = new TextEncoder();

      const readableStream = new ReadableStream<Uint8Array>({
        async start(controller) {
          // Send one Server-Sent Event to the client.
          function sendEvent(payload: Record<string, unknown>) {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify(payload)}\n\n`),
            );
          }

          try {
            let content = "";

            // Generate and send incremental text chunks.
            for await (const chunk of streamAIResponse(aiRequest)) {
              content += chunk;

              sendEvent({
                type: "chunk",
                text: chunk,
              });
            }

            // Validate and prepare structured output before persistence.
            let structuredOutput: Record<string, unknown> | null = null;

            if (responseFormat === "json") {
              let parsed: unknown;

              try {
                parsed = JSON.parse(content);
              } catch {
                throw new AIError(
                  "The AI service returned invalid JSON.",
                  "INVALID_STRUCTURED_OUTPUT",
                  502,
                );
              }

              if (
                typeof parsed !== "object" ||
                parsed === null ||
                Array.isArray(parsed)
              ) {
                throw new AIError(
                  "Structured AI output must be a JSON object.",
                  "INVALID_STRUCTURED_OUTPUT",
                  502,
                );
              }

              structuredOutput = parsed as Record<string, unknown>;
            }

            // Notify the client immediately after successful generation
            // and structured-output validation.
            sendEvent({
              type: "done",
              conversationId: activeConversationId ?? null,
            });

            // Persist the completed assistant response after notifying the client.
            // Keep the server stream alive until persistence finishes.
            if (authenticatedUserId && activeConversationId) {
              try {
                await appendMessage(
                  authenticatedUserId,
                  activeConversationId,
                  {
                    role: "assistant",
                    content,
                    structuredOutput,
                  },
                );
              } catch (persistenceError) {
                console.error(
                  "Failed to persist streamed assistant response:",
                  persistenceError,
                );
              }
            }

          } catch (error) {
            console.error("AI streaming error:", error);

            sendEvent({
              type: "error",
              error:
                error instanceof AIError
                  ? error.message
                  : "Unable to complete the AI response. Please try again.",
              code:
                error instanceof AIError
                  ? error.code
                  : "AI_STREAM_FAILED",
              conversationId: activeConversationId ?? null,
            });
          } finally {
            controller.close();
          }
        },
      });

      return new Response(readableStream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }
     
    const response = await generateAIResponse(aiRequest);

    // Persist the assistant response when conversation mode is enabled.
   if (authenticatedUserId && activeConversationId) {
      let structuredOutput: Record<string, unknown> | null = null;

      if (responseFormat === "json") {
        const parsed: unknown = JSON.parse(response.content);

        if (
          typeof parsed === "object" &&
          parsed !== null &&
          !Array.isArray(parsed)
        ) {
          structuredOutput = parsed as Record<string, unknown>;
        } else {
          throw new AIError(
            "Structured AI output must be a JSON object.",
            "INVALID_STRUCTURED_OUTPUT",
            502,
          );
        }
      }

      await appendMessage(authenticatedUserId, activeConversationId, {
        role: "assistant",
        content: response.content,
        structuredOutput,
      });
    }

    // Return the generated AI response.
    return NextResponse.json({
      success: true,
      data: {
        ...response,
        conversationId: activeConversationId ?? null,
      },
    });

  } catch (error) {

    if (
      error instanceof Error &&
      error.message === "Conversation not found."
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Conversation not found.",
          code: "CONVERSATION_NOT_FOUND",
        },
        { status: 404 },
      );
    }
    
    // Return standardized errors raised by the AI service.
    if (error instanceof AIError) {
      return NextResponse.json(
        {
          success: false,
          error: error.message,
          code: error.code,
          data: {
            conversationId: activeConversationId ?? null,
          },
        },
        { status: error.statusCode },
      );
    }

    // Log unexpected errors on the server without exposing
    // internal implementation details to the API consumer.
    console.error("AI generation API error:", error);

    return NextResponse.json(
      {
        success: false,
        error: "An unexpected error occurred.",
        data: {
          conversationId: activeConversationId ?? null,
        },
      },
      { status: 500 },
    );
  }
}
