
import { beforeEach, describe, expect, it, vi } from "vitest";

import { withUser } from "@/lib/security/with-user";
import { customerSearchTool } from "@/modules/agents/tools/customer-search/customer-search.tool";

vi.mock("@/lib/security/with-user", () => ({
  withUser: vi.fn(),
}));

const mockFindMany = vi.fn();
const mockCount = vi.fn();

const mockTransaction = {
  customers: {
    findMany: mockFindMany,
    count: mockCount,
  },
};

const testContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  conversationId: "22222222-2222-4222-8222-222222222222",
};

const testInput = {
  workspaceId: "33333333-3333-4333-8333-333333333333",
  name: "Rahul",
  limit: 20,
  offset: 0,
};

const testCustomer = {
  id: "44444444-4444-4444-8444-444444444444",
  name: "Rahul Sharma",
  email: "rahul@example.com",
  phone: "9876543210",
  company: "Genpire",
  notes: "Potential customer",
  created_at: new Date("2026-12-01T10:00:00.000Z"),
};

describe("Customer Search Tool", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(withUser).mockImplementation(async (_userId, callback) =>
      callback(mockTransaction as never),
    );

    mockFindMany.mockResolvedValue([testCustomer]);
    mockCount.mockResolvedValue(1);
  });

  it("should search customers by name", async () => {
    const result = await customerSearchTool.execute(
      testInput,
      testContext,
    );

    expect(withUser).toHaveBeenCalledWith(
      testContext.userId,
      expect.any(Function),
    );

    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          workspace_id: testInput.workspaceId,
          name: {
            contains: "Rahul",
            mode: "insensitive",
          },
        },
      }),
    );

    expect(result.customers).toHaveLength(1);
    expect(result.customers[0].name).toBe("Rahul Sharma");
  });

  it("should support email, company, and phone filters", async () => {
    await customerSearchTool.execute(
      {
        workspaceId: testInput.workspaceId,
        email: "example.com",
        company: "Genpire",
        phone: "987",
        limit: 20,
        offset: 0,
      },
      testContext,
    );

    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          workspace_id: testInput.workspaceId,
          email: {
            contains: "example.com",
            mode: "insensitive",
          },
          company: {
            contains: "Genpire",
            mode: "insensitive",
          },
          phone: {
            contains: "987",
          },
        },
      }),
    );
  });

  it("should apply default pagination", async () => {
    const parsedInput = customerSearchTool.inputSchema.parse({
        workspaceId: testInput.workspaceId,
        name: testInput.name,
    });

    expect(parsedInput.limit).toBe(20);
    expect(parsedInput.offset).toBe(0);

    await customerSearchTool.execute(parsedInput, testContext);

    expect(mockFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
        take: 20,
        skip: 0,
        orderBy: {
            created_at: "desc",
        },
        }),
    );
    });

  it("should support custom pagination", async () => {
    const result = await customerSearchTool.execute(
      {
        ...testInput,
        limit: 10,
        offset: 20,
      },
      testContext,
    );

    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 10,
        skip: 20,
      }),
    );

    expect(result.limit).toBe(10);
    expect(result.offset).toBe(20);
  });

  it("should return the total matching customer count", async () => {
    mockCount.mockResolvedValue(25);

    const result = await customerSearchTool.execute(
      testInput,
      testContext,
    );

    expect(result.count).toBe(25);
    expect(mockCount).toHaveBeenCalledWith({
        where: {
            workspace_id: testInput.workspaceId,
            name: {
            contains: "Rahul",
            mode: "insensitive",
            },
        },
    });
  });

  it("should reject input without a search filter", async () => {
    await expect(
      customerSearchTool.inputSchema.parseAsync({
        workspaceId: testInput.workspaceId,
      }),
    ).rejects.toThrow(
      "At least one customer search filter is required.",
    );

    expect(withUser).not.toHaveBeenCalled();
  });

  it("should reject an invalid workspace ID", async () => {
    await expect(
      customerSearchTool.inputSchema.parseAsync({
        workspaceId: "invalid-workspace",
        name: "Rahul",
      }),
    ).rejects.toThrow();

    expect(withUser).not.toHaveBeenCalled();
  });

  it("should reject pagination outside supported limits", async () => {
    await expect(
      customerSearchTool.inputSchema.parseAsync({
        ...testInput,
        limit: 101,
      }),
    ).rejects.toThrow();

    await expect(
      customerSearchTool.inputSchema.parseAsync({
        ...testInput,
        offset: -1,
      }),
    ).rejects.toThrow();
  });

  it("should propagate database errors", async () => {
    mockFindMany.mockRejectedValue(
      new Error("Database connection failed"),
    );

    await expect(
      customerSearchTool.execute(testInput, testContext),
    ).rejects.toThrow("Database connection failed");
  });

  it("should return an empty result when no customers match", async () => {
    mockFindMany.mockResolvedValue([]);
    mockCount.mockResolvedValue(0);

    const result = await customerSearchTool.execute(
      testInput,
      testContext,
    );

    expect(result.customers).toEqual([]);
    expect(result.count).toBe(0);
  });
});
