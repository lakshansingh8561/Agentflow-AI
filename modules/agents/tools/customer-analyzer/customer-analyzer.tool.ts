
import { generateAIResponse } from "../../../ai/services/ai.service";
import type { AgentTool } from "../../registry/tool.types";
import {
  CustomerAnalysisInputSchema,
  CustomerAnalysisOutputSchema,
  CustomerAnalysisJsonSchema,
  type CustomerAnalysisInput,
  type CustomerAnalysisOutput,
} from "./customer-analyzer.schema";

export const customerAnalyzerTool: AgentTool<
  typeof CustomerAnalysisInputSchema,
  typeof CustomerAnalysisOutputSchema
> = {
  metadata: {
    name: "customer_analyzer",
    description:
      "Analyze supplied customer information and generate structured business insights, opportunities, and recommended actions.",
    category: "customers",
    tags: ["customer", "analyze", "insights", "business"],
    riskLevel: "low",
    requiredPermissions: [],
    requiresApproval: false,
  },

  inputSchema: CustomerAnalysisInputSchema,
  outputSchema: CustomerAnalysisOutputSchema,

  async execute(
    input: CustomerAnalysisInput
  ): Promise<CustomerAnalysisOutput> {
    const customerInformation = {
      name: input.name,
      email: input.email,
      phone: input.phone,
      company: input.company,
      notes: input.notes,
    };

    const response = await generateAIResponse({
      systemInstruction: `
            You are a business customer analyst.

            Analyze only the customer information explicitly provided.
            Never invent customer details, interactions, preferences, or business facts.
            Clearly distinguish known information from reasonable possibilities.
            If information is insufficient, say so rather than making assumptions.
            Keep recommendations practical, relevant, and concise.
            Return only valid JSON matching the supplied response schema.
      `.trim(),

      prompt: `
            Analyze the following customer information and provide useful business insights.

            Customer information:
            ${JSON.stringify(customerInformation, null, 2)}

            Return:
            - A concise customer summary.
            - Potential customer needs supported by the available information.
            - Relevant business opportunities.
            - A practical engagement strategy.
            - Recommended actions with priority and reasons.
            - An overall confidence level based on the available information.
      `.trim(),

      temperature: 0.3,
      maxOutputTokens: 1200,
      responseFormat: "json",
      responseSchema: CustomerAnalysisJsonSchema,
    });

    // Parse and validate the AI response before returning it to the agent.
    const parsedResponse: unknown = JSON.parse(response.content);

    return CustomerAnalysisOutputSchema.parse(parsedResponse);
  },
};
