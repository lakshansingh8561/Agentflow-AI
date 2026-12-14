import { beforeEach, describe, expect, it, vi } from "vitest";

import { withUser } from "@/lib/security/with-user";
import { assertToolPermissions } from "@/modules/agents/services/tool-permission.service";
import type { AgentToolMetadata, ToolExecutionContext } from "@/modules/agents/registry/tool.types";

vi.mock("@/lib/security/with-user", () => ({
  withUser: vi.fn(),
}));

const mockWithUser = vi.mocked(withUser);
const mockQueryRaw = vi.fn();

const context: ToolExecutionContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  conversationId: "22222222-2222-4222-8222-222222222222",
};

const metadata: AgentToolMetadata = {
  name: "customer_search",
  description: "Search workspace customers",
  category: "customers",
  tags: ["customer", "search"],
  riskLevel: "low",
  requiredPermissions: ["customers:read"],
  requiresApproval: false,
};

const input = {
  workspaceId: "33333333-3333-4333-8333-333333333333",
  name: "Acme",
};

describe("Tool Permission Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should allow tools that require no permissions", async () => {
    await expect(
      assertToolPermissions(
        { ...metadata, requiredPermissions: [] },
        {},
        context
      )
    ).resolves.toBeUndefined();

    expect(mockWithUser).not.toHaveBeenCalled();
  });

  it("should allow a workspace member", async () => {
    mockWithUser.mockResolvedValue(true);

    await expect(
      assertToolPermissions(metadata, input, context)
    ).resolves.toBeUndefined();

    expect(mockWithUser).toHaveBeenCalledWith(
      context.userId,
      expect.any(Function)
    );
  });

  it("should reject a user who is not a workspace member", async () => {
    mockQueryRaw.mockResolvedValue([{ is_member: false }]);

    mockWithUser.mockImplementation(async (_userId, callback) =>
      callback({ $queryRaw: mockQueryRaw } as never)
    );

    await expect(
      assertToolPermissions(metadata, input, context)
    ).rejects.toThrow(/not authorized/i);

    expect(mockWithUser).toHaveBeenCalledWith(
      context.userId,
      expect.any(Function)
    );

    expect(mockQueryRaw).toHaveBeenCalled();
  });

  it("should reject unsupported permissions", async () => {
    await expect(
      assertToolPermissions(
        { ...metadata, requiredPermissions: ["customers:delete"] },
        input,
        context
      )
    ).rejects.toThrow(/unsupported tool permission/i);

    expect(mockWithUser).not.toHaveBeenCalled();
  });

  it("should propagate workspace authorization errors", async () => {
    mockWithUser.mockRejectedValue(new Error("Database unavailable"));

    await expect(
      assertToolPermissions(metadata, input, context)
    ).rejects.toThrow("Database unavailable");
  });
});