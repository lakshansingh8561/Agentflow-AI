
import { z } from "zod";

// Validate the customer information supplied for analysis.
export const CustomerAnalysisInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().optional(),
  phone: z.string().trim().max(30).optional(),
  company: z.string().trim().max(200).optional(),
  notes: z.string().trim().max(5000).optional(),
});

// Validate the structured business insights returned by the AI.
export const CustomerAnalysisOutputSchema = z.object({
  summary: z.string().min(1).max(1000),

  customerNeeds: z.array(
    z.string().min(1).max(300),
  ).max(5),

  opportunities: z.array(
    z.string().min(1).max(300),
  ).max(5),

  engagementStrategy: z.string().min(1).max(1000),

  recommendedActions: z.array(
    z.object({
      action: z.string().min(1).max(300),
      priority: z.enum(["low", "medium", "high"]),
      reason: z.string().min(1).max(500),
    }),
  ).max(5),

  confidence: z.enum(["low", "medium", "high"]),
});

export type CustomerAnalysisInput = z.infer<
  typeof CustomerAnalysisInputSchema
>;

export type CustomerAnalysisOutput = z.infer<
  typeof CustomerAnalysisOutputSchema
>;

// JSON Schema passed to the centralized AI service.
// Zod separately validates the parsed result in the application.
export const CustomerAnalysisJsonSchema: Record<string, unknown> = {
  type: "object",
  properties: {
    summary: {
      type: "string",
    },
    customerNeeds: {
      type: "array",
      items: { type: "string" },
      maxItems: 5,
    },
    opportunities: {
      type: "array",
      items: { type: "string" },
      maxItems: 5,
    },
    engagementStrategy: {
      type: "string",
    },
    recommendedActions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          action: { type: "string" },
          priority: {
            type: "string",
            enum: ["low", "medium", "high"],
          },
          reason: { type: "string" },
        },
        required: ["action", "priority", "reason"],
        additionalProperties: false,
      },
      maxItems: 5,
    },
    confidence: {
      type: "string",
      enum: ["low", "medium", "high"],
    },
  },
  required: [
    "summary",
    "customerNeeds",
    "opportunities",
    "engagementStrategy",
    "recommendedActions",
    "confidence",
  ],
  additionalProperties: false,
};
