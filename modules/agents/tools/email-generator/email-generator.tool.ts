import { generateAIResponse } from "@/modules/ai/services/ai.service";
import type { AgentTool } from "@/modules/agents/registry/tool.types";

import {
  EmailGeneratorInputSchema,
  EmailGeneratorOutputSchema,
  EmailGeneratorJsonSchema,
} from "./email-generator.schema";

export const emailGeneratorTool: AgentTool<
  typeof EmailGeneratorInputSchema,
  typeof EmailGeneratorOutputSchema
> = {
  metadata: {
    name: "email_generator",
    description:
      "Generate personalized business emails using recipient information, purpose, context, and tone. Does not send emails.",
    category: "communication",
    tags: ["email", "communication", "content", "business"],
    riskLevel: "low",
    requiredPermissions: [],
    requiresApproval: false,
  },

  inputSchema: EmailGeneratorInputSchema,
  outputSchema: EmailGeneratorOutputSchema,

  async execute(input) {
    const emailContext = {
      recipientName: input.recipientName,
      recipientEmail: input.recipientEmail,
      company: input.company,
      purpose: input.purpose,
      additionalContext: input.context,
      requestedTone: input.tone,
    };

    const response = await generateAIResponse({
      systemInstruction: [
        "You are a professional business email writing assistant.",
        "Generate clear, natural, personalized business emails.",
        "Use only the recipient information and context provided.",
        "Never invent facts, commitments, prices, or business details.",
        "Follow the requested tone.",
        "Return valid JSON matching the supplied response schema.",
        "Generate the email content only; do not send the email.",
      ].join(" "),

      prompt: `Generate a personalized business email using the following information:\n${JSON.stringify(
        emailContext,
        null,
        2
      )}`,

      temperature: 0.5,
      maxOutputTokens: 1200,
      responseFormat: "json",
      responseSchema: EmailGeneratorJsonSchema,
    });

    const parsedResponse: unknown = JSON.parse(response.content);

    const validatedOutput =
      EmailGeneratorOutputSchema.parse(parsedResponse);

    // Ensure the returned tone matches the requested tone.
    return {
      ...validatedOutput,
      tone: input.tone,
    };
  },
};