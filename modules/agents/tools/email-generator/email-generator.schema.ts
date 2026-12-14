import { z } from "zod";

// Validate the information required to generate a personalized email.
export const EmailGeneratorInputSchema = z.object({
  recipientName: z.string().trim().min(1).max(200),
  recipientEmail: z.string().trim().email().optional(),
  company: z.string().trim().max(200).optional(),
  purpose: z.string().trim().min(1).max(500),
  context: z.string().trim().max(3000).optional(),
  tone: z
    .enum(["professional", "friendly", "formal", "persuasive"])
    .default("professional"),
});

// Validate the generated email content.
export const EmailGeneratorOutputSchema = z.object({
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(5000),
  tone: z.enum(["professional", "friendly", "formal", "persuasive"]),
});

export type EmailGeneratorInput = z.infer<
  typeof EmailGeneratorInputSchema
>;

export type EmailGeneratorOutput = z.infer<
  typeof EmailGeneratorOutputSchema
>;

// JSON Schema passed to the centralized AI service.
export const EmailGeneratorJsonSchema: Record<string, unknown> = {
  type: "object",
  properties: {
    subject: {
      type: "string",
    },
    body: {
      type: "string",
    },
    tone: {
      type: "string",
      enum: ["professional", "friendly", "formal", "persuasive"],
    },
  },
  required: ["subject", "body", "tone"],
  additionalProperties: false,
};