import type {
  WorkflowNode,
  WorkflowNodeType,
} from "@/modules/workflows/definitions/workflow.types";

export interface NodeTemplateDefinition {
  type: WorkflowNodeType;
  label: string;
  description: string;
  defaultName: string;
  defaultConfig: () => WorkflowNode["config"];
}

export interface BusinessToolOption {
  name: string;
  label: string;
  description: string;
  sampleArguments: Record<string, unknown>;
}

export const AVAILABLE_BUSINESS_TOOLS: BusinessToolOption[] = [
  {
    name: "customer_search",
    label: "Customer Search",
    description: "Search customers by name, email, or company.",
    sampleArguments: { query: "{{trigger.customerEmail}}" },
  },
  {
    name: "customer_analyzer",
    label: "Customer Analyzer",
    description: "Analyze customer profile and recent tasks.",
    sampleArguments: { customerId: "{{trigger.customerId}}" },
  },
  {
    name: "email_generator",
    label: "Email Generator",
    description: "Generate a personalized customer email draft.",
    sampleArguments: {
      recipientName: "{{trigger.customerName}}",
      purpose: "Follow up on request",
    },
  },
  {
    name: "task_creator",
    label: "Task Creator",
    description: "Create a follow-up task in the workspace.",
    sampleArguments: {
      title: "Follow up with customer",
      priority: "medium",
    },
  },
  {
    name: "database_reader",
    label: "Database Reader",
    description: "Query workspace records safely (read-only).",
    sampleArguments: { entity: "customers", limit: 10 },
  },
];

export const NODE_TEMPLATES: NodeTemplateDefinition[] = [
  {
    type: "trigger",
    label: "Trigger",
    description: "Starts workflow via manual, webhook, or event trigger.",
    defaultName: "Workflow Trigger",
    defaultConfig: () => ({
      triggerType: "manual",
    }),
  },
  {
    type: "ai_agent",
    label: "AI Agent",
    description: "Runs the LangGraph AI agent with custom instructions.",
    defaultName: "AI Agent",
    defaultConfig: () => ({
      instruction: "Analyze the incoming request and provide a concise response.",
      streamResponse: false,
    }),
  },
  {
    type: "condition",
    label: "Condition",
    description: "Evaluates rules and routes to True or False branch.",
    defaultName: "Condition",
    defaultConfig: () => ({
      logic: "and",
      rules: [
        {
          id: "rule-1",
          field: "amount",
          operator: "greater_than",
          value: 100,
        },
      ],
    }),
  },
  {
    type: "action",
    label: "Action",
    description: "Executes a registered business tool operation.",
    defaultName: "Business Action",
    defaultConfig: () => ({
      toolName: "task_creator",
      arguments: {
        title: "Follow-up task",
        priority: "medium",
      },
    }),
  },
  {
    type: "approval",
    label: "Approval",
    description: "Pauses execution until a human approves or rejects.",
    defaultName: "Human Approval",
    defaultConfig: () => ({
      title: "Approval Required",
      description: "Please review and approve this workflow step.",
    }),
  },
];

export function getNodeTemplate(type: WorkflowNodeType): NodeTemplateDefinition {
  const found = NODE_TEMPLATES.find((item) => item.type === type);
  if (!found) {
    throw new Error(`Unsupported workflow node type: ${type}`);
  }
  return found;
}
