
import { beforeEach, describe, expect, it, vi } from "vitest";

import { withUser } from "@/lib/security/with-user";
import { databaseReaderTool } from "@/modules/agents/tools/database-reader/database-reader.tool";

vi.mock("@/lib/security/with-user", () => ({
  withUser: vi.fn(),
}));

const mockCustomerFindMany = vi.fn();
const mockCustomerCount = vi.fn();
const mockTaskFindMany = vi.fn();
const mockTaskCount = vi.fn();

const mockTransaction = {
  customers: {
    findMany: mockCustomerFindMany,
    count: mockCustomerCount,
  },
  tasks: {
    findMany: mockTaskFindMany,
    count: mockTaskCount,
  },
};

const testContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  conversationId: "22222222-2222-4222-8222-222222222222",
};

const workspaceId = "33333333-3333-4333-8333-333333333333";
const customerId = "44444444-4444-4444-8444-444444444444";
const taskId = "55555555-5555-4555-8555-555555555555";

const testCustomer = {
  id: customerId,
  name: "Alex Morgan",
  email: "alex@example.com",
  phone: "1234567890",
  company: "Example Inc.",
  notes: "Interested in ecommerce solutions.",
  created_at: new Date("2026-12-02T10:00:00.000Z"),
};

const testTask = {
  id: taskId,
  customer_id: customerId,
  title: "Follow up with customer",
  description: "Discuss requirements.",
  priority: "high",
  status: "pending",
  due_at: null,
  created_at: new Date("2026-12-02T10:00:00.000Z"),
};

describe("Database Reader Tool", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(withUser).mockImplementation(async (_userId, callback) =>
      callback(mockTransaction as never),
    );

    mockCustomerFindMany.mockResolvedValue([testCustomer]);
    mockCustomerCount.mockResolvedValue(1);

    mockTaskFindMany.mockResolvedValue([testTask]);
    mockTaskCount.mockResolvedValue(1);
  });

  it("should read customer records successfully", async () => {
    const result = await databaseReaderTool.execute(
      {
        workspaceId,
        resource: "customers",
        limit: 20,
        offset: 0,
      },
      testContext,
    );

    expect(result.resource).toBe("customers");
    expect(result.customers).toHaveLength(1);
    expect(result.customers[0].id).toBe(customerId);
    expect(result.tasks).toEqual([]);
    expect(result.count).toBe(1);
  });

  it("should read task records successfully", async () => {
    const result = await databaseReaderTool.execute(
      {
        workspaceId,
        resource: "tasks",
        limit: 20,
        offset: 0,
      },
      testContext,
    );

    expect(result.resource).toBe("tasks");
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0].id).toBe(taskId);
    expect(result.customers).toEqual([]);
    expect(result.count).toBe(1);
  });

  it("should execute database operations through withUser", async () => {
    await databaseReaderTool.execute(
      {
        workspaceId,
        resource: "customers",
        limit: 20,
        offset: 0,
      },
      testContext,
    );

    expect(withUser).toHaveBeenCalledWith(
      testContext.userId,
      expect.any(Function),
    );
  });

  it("should scope customer queries to the requested workspace", async () => {
    await databaseReaderTool.execute(
      {
        workspaceId,
        resource: "customers",
        limit: 20,
        offset: 0,
      },
      testContext,
    );

    expect(mockCustomerFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { workspace_id: workspaceId },
      }),
    );

    expect(mockCustomerCount).toHaveBeenCalledWith({
      where: { workspace_id: workspaceId },
    });
  });

  it("should scope task queries to the requested workspace", async () => {
    await databaseReaderTool.execute(
      {
        workspaceId,
        resource: "tasks",
        limit: 20,
        offset: 0,
      },
      testContext,
    );

    expect(mockTaskFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { workspace_id: workspaceId },
      }),
    );
  });

  it("should filter customer records by record ID", async () => {
    await databaseReaderTool.execute(
      {
        workspaceId,
        resource: "customers",
        recordId: customerId,
        limit: 20,
        offset: 0,
      },
      testContext,
    );

    expect(mockCustomerFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          workspace_id: workspaceId,
          id: customerId,
        },
      }),
    );
  });

  it("should filter task records by record ID", async () => {
    await databaseReaderTool.execute(
      {
        workspaceId,
        resource: "tasks",
        recordId: taskId,
        limit: 20,
        offset: 0,
      },
      testContext,
    );

    expect(mockTaskFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          workspace_id: workspaceId,
          id: taskId,
        },
      }),
    );
  });

  it("should apply pagination to customer queries", async () => {
    await databaseReaderTool.execute(
      {
        workspaceId,
        resource: "customers",
        limit: 10,
        offset: 20,
      },
      testContext,
    );

    expect(mockCustomerFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 10,
        skip: 20,
      }),
    );
  });

  it("should apply pagination to task queries", async () => {
    await databaseReaderTool.execute(
      {
        workspaceId,
        resource: "tasks",
        limit: 5,
        offset: 15,
      },
      testContext,
    );

    expect(mockTaskFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 5,
        skip: 15,
      }),
    );
  });

  it("should reject invalid workspace IDs", async () => {
    await expect(
      databaseReaderTool.inputSchema.parseAsync({
        workspaceId: "invalid-id",
        resource: "customers",
      }),
    ).rejects.toThrow();

    expect(withUser).not.toHaveBeenCalled();
  });

  it("should reject unsupported resources", async () => {
    await expect(
      databaseReaderTool.inputSchema.parseAsync({
        workspaceId,
        resource: "users",
      }),
    ).rejects.toThrow();

    expect(withUser).not.toHaveBeenCalled();
  });

  it("should reject invalid record IDs", async () => {
    await expect(
      databaseReaderTool.inputSchema.parseAsync({
        workspaceId,
        resource: "customers",
        recordId: "invalid-id",
      }),
    ).rejects.toThrow();
  });

  it("should apply default pagination values", () => {
    const parsedInput = databaseReaderTool.inputSchema.parse({
      workspaceId,
      resource: "customers",
    });

    expect(parsedInput.limit).toBe(20);
    expect(parsedInput.offset).toBe(0);
  });

  it("should reject pagination beyond the allowed limit", async () => {
    await expect(
      databaseReaderTool.inputSchema.parseAsync({
        workspaceId,
        resource: "customers",
        limit: 101,
      }),
    ).rejects.toThrow();
  });

  it("should propagate customer database errors", async () => {
    mockCustomerFindMany.mockRejectedValue(
      new Error("Customer database query failed"),
    );

    await expect(
      databaseReaderTool.execute(
        {
          workspaceId,
          resource: "customers",
          limit: 20,
          offset: 0,
        },
        testContext,
      ),
    ).rejects.toThrow("Customer database query failed");
  });

  it("should propagate task database errors", async () => {
    mockTaskFindMany.mockRejectedValue(
      new Error("Task database query failed"),
    );

    await expect(
      databaseReaderTool.execute(
        {
          workspaceId,
          resource: "tasks",
          limit: 20,
          offset: 0,
        },
        testContext,
      ),
    ).rejects.toThrow("Task database query failed");
  });
});
