import { beforeEach, describe, expect, it, vi } from "vitest";

import { withUser } from "@/lib/security/with-user";
import {
  approveToolCall,
  createToolApproval,
  hashToolArguments,
  rejectToolCall,
  verifyToolApproval,
} from "@/modules/agents/services/tool-approval.service";
import type {
  AgentToolMetadata,
  ToolExecutionContext,
} from "@/modules/agents/registry/tool.types";
import type { AgentToolCall } from "@/modules/agents/types/agent.types";

vi.mock("@/lib/security/with-user", () => ({
  withUser: vi.fn(),
}));

const mockWithUser = vi.mocked(withUser);

const mockCreate = vi.fn();
const mockFindFirst = vi.fn();
const mockQueryRaw = vi.fn();

const mockTransaction = {
  agent_tool_approvals: {
    create: mockCreate,
    findFirst: mockFindFirst,
  },
  $queryRaw: mockQueryRaw,
};

const context: ToolExecutionContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  conversationId: "22222222-2222-4222-8222-222222222222",
};

const toolCall: AgentToolCall = {
  id: "call_123",
  name: "task_creator",
  arguments: {
    workspaceId: "33333333-3333-4333-8333-333333333333",
    title: "Follow up with customer",
    priority: "high",
  },
};

const metadata: AgentToolMetadata = {
  name: "task_creator",
  description: "Create a business task",
  category: "tasks",
  tags: ["task", "create"],
  riskLevel: "medium",
  requiredPermissions: ["tasks:create"],
  requiresApproval: true,
};

describe("Tool Approval Service", () => {
  mockFindFirst.mockResolvedValue({ id: "approval_123" });
  beforeEach(() => {
    vi.clearAllMocks();

    mockWithUser.mockImplementation(async (_userId, callback) => {
      return callback(mockTransaction as never);
    });

    mockCreate.mockResolvedValue({
      id: "approval_123",
      tool_call_id: toolCall.id,
      tool_name: metadata.name,
      status: "pending",
      expires_at: new Date(),
      created_at: new Date(),
    });

    mockQueryRaw.mockResolvedValue([{ approved: true, rejected: true }]);
  });

  describe("verifyToolApproval", () => {
    const approvalInput = {
        approvalId: "44444444-4444-4444-8444-444444444444",
        toolCall,
        metadata,
    };

    it("should verify an approved matching tool call", async () => {
        await expect(
        verifyToolApproval(approvalInput, context)
        ).resolves.toBe(true);

        expect(mockFindFirst).toHaveBeenCalledWith({
        where: expect.objectContaining({
            id: approvalInput.approvalId,
            user_id: context.userId,
            conversation_id: context.conversationId,
            tool_call_id: toolCall.id,
            tool_name: metadata.name,
            arguments_hash: hashToolArguments(toolCall.arguments),
            status: "approved",
            approved_at: { not: null },
            expires_at: { gt: expect.any(Date) },
        }),
        select: { id: true },
        });
    });

    it("should return false when no matching approval exists", async () => {
        mockFindFirst.mockResolvedValue(null);

        await expect(
        verifyToolApproval(approvalInput, context)
        ).resolves.toBe(false);
    });

    it("should reject an invalid approval ID without querying the database", async () => {
        await expect(
        verifyToolApproval(
            { ...approvalInput, approvalId: "invalid-id" },
            context
        )
        ).resolves.toBe(false);

        expect(mockFindFirst).not.toHaveBeenCalled();
    });

    it("should reject a tool name mismatch", async () => {
        await expect(
        verifyToolApproval(
            {
            ...approvalInput,
            metadata: { ...metadata, name: "customer_search" },
            },
            context
        )
        ).resolves.toBe(false);

        expect(mockFindFirst).not.toHaveBeenCalled();
    });

    it("should reject tools that do not require approval", async () => {
        await expect(
        verifyToolApproval(
            {
            ...approvalInput,
            metadata: { ...metadata, requiresApproval: false },
            },
            context
        )
        ).resolves.toBe(false);

        expect(mockFindFirst).not.toHaveBeenCalled();
    });

    it("should reject changed tool arguments", async () => {
        const changedToolCall = {
            ...toolCall,
            arguments: {
            ...toolCall.arguments,
            title: "Different task",
            },
        };

        await expect(
            verifyToolApproval(
            { ...approvalInput, toolCall: changedToolCall },
            context
            )
        ).resolves.toBe(false);

        expect(mockFindFirst).toHaveBeenCalledWith(
            expect.objectContaining({
            where: expect.objectContaining({
                arguments_hash: hashToolArguments(changedToolCall.arguments),
            }),
            })
        );
    });

    it("should propagate database errors", async () => {
        mockFindFirst.mockRejectedValue(new Error("Database unavailable"));

        await expect(
        verifyToolApproval(approvalInput, context)
        ).rejects.toThrow("Database unavailable");
    });
    });

  describe("hashToolArguments", () => {
    it("should generate the same hash regardless of object key order", () => {
      const first = hashToolArguments({
        name: "Acme",
        details: { city: "Delhi", country: "India" },
      });

      const second = hashToolArguments({
        details: { country: "India", city: "Delhi" },
        name: "Acme",
      });

      expect(first).toBe(second);
      expect(first).toMatch(/^[a-f0-9]{64}$/);
    });

    it("should generate different hashes for different arguments", () => {
      expect(
        hashToolArguments({ title: "Task A" })
      ).not.toBe(
        hashToolArguments({ title: "Task B" })
      );
    });
  });

  describe("createToolApproval", () => {
    it("should create a pending approval with a 15-minute expiry", async () => {
      const startTime = Date.now();

      const result = await createToolApproval(
        toolCall,
        metadata,
        context
      );

      const call = mockCreate.mock.calls[0][0];
      const expiresAt = call.data.expires_at as Date;

      expect(result.status).toBe("pending");
      expect(call.data).toMatchObject({
        tool_call_id: toolCall.id,
        user_id: context.userId,
        conversation_id: context.conversationId,
        workspace_id: toolCall.arguments.workspaceId,
        tool_name: metadata.name,
        status: "pending",
      });

      expect(expiresAt.getTime()).toBeGreaterThanOrEqual(
        startTime + 15 * 60 * 1000
      );

      expect(expiresAt.getTime()).toBeLessThanOrEqual(
        Date.now() + 15 * 60 * 1000
      );
    });

    it("should reject tools that do not require approval", async () => {
      await expect(
        createToolApproval(
          toolCall,
          { ...metadata, requiresApproval: false },
          context
        )
      ).rejects.toThrow(/does not require approval/i);

      expect(mockCreate).not.toHaveBeenCalled();
    });

    it("should reject mismatched tool names", async () => {
      await expect(
        createToolApproval(
          toolCall,
          { ...metadata, name: "customer_search" },
          context
        )
      ).rejects.toThrow(/does not match/i);

      expect(mockCreate).not.toHaveBeenCalled();
    });

    it("should reject empty tool call IDs", async () => {
      await expect(
        createToolApproval(
          { ...toolCall, id: " " },
          metadata,
          context
        )
      ).rejects.toThrow(/valid tool call ID/i);

      expect(mockCreate).not.toHaveBeenCalled();
    });

    it("should propagate duplicate approval and database errors", async () => {
      mockCreate.mockRejectedValue(
        new Error("Unique constraint violation")
      );

      await expect(
        createToolApproval(toolCall, metadata, context)
      ).rejects.toThrow("Unique constraint violation");
    });
  });

  describe("approveToolCall", () => {
    it("should approve through the database function", async () => {
      mockQueryRaw.mockResolvedValue([{ approved: true }]);

      await expect(
        approveToolCall("44444444-4444-4444-8444-444444444444", context)
      ).resolves.toBe(true);

      expect(mockWithUser).toHaveBeenCalledWith(
        context.userId,
        expect.any(Function)
      );
      expect(mockQueryRaw).toHaveBeenCalled();
    });

    it("should return false when approval is not permitted", async () => {
      mockQueryRaw.mockResolvedValue([{ approved: false }]);

      await expect(
        approveToolCall("44444444-4444-4444-8444-444444444444", context)
      ).resolves.toBe(false);
    });

    it("should propagate database errors", async () => {
      mockQueryRaw.mockRejectedValue(new Error("Database unavailable"));

      await expect(
        approveToolCall("44444444-4444-4444-8444-444444444444", context)
      ).rejects.toThrow("Database unavailable");
    });
  });

  describe("rejectToolCall", () => {
    it("should reject through the database function", async () => {
      mockQueryRaw.mockResolvedValue([{ rejected: true }]);

      await expect(
        rejectToolCall("44444444-4444-4444-8444-444444444444", context)
      ).resolves.toBe(true);

      expect(mockQueryRaw).toHaveBeenCalled();
    });

    it("should return false when rejection is not permitted", async () => {
      mockQueryRaw.mockResolvedValue([{ rejected: false }]);

      await expect(
        rejectToolCall("44444444-4444-4444-8444-444444444444", context)
      ).resolves.toBe(false);
    });
  });
});