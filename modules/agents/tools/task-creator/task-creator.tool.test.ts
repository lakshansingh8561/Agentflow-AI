import { beforeEach, describe, expect, it, vi } from "vitest";

import { withUser } from "@/lib/security/with-user";
import { taskCreatorTool } from "@/modules/agents/tools/task-creator/task-creator.tool";

vi.mock("@/lib/security/with-user", () => ({
  withUser: vi.fn(),
}));

const mockCreate = vi.fn();

const mockTransaction = {
  tasks: {
    create: mockCreate,
  },
};

const testContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  conversationId: "22222222-2222-4222-8222-222222222222",
};

const testInput = {
  workspaceId: "33333333-3333-4333-8333-333333333333",
  customerId: "44444444-4444-4444-8444-444444444444",
  title: "Follow up with customer",
  description: "Discuss ecommerce requirements.",
  priority: "high" as const,
};

const testTask = {
  id: "55555555-5555-4555-8555-555555555555",
  workspace_id: testInput.workspaceId,
  customer_id: testInput.customerId,
  title: testInput.title,
  description: testInput.description,
  priority: "high",
  status: "pending",
  due_at: null,
  created_at: new Date("2026-12-02T10:00:00.000Z"),
};

describe("Task Creator Tool", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(withUser).mockImplementation(async (_userId, callback) =>
      callback(mockTransaction as never),
    );

    mockCreate.mockResolvedValue(testTask);
  });

  it("should create a task successfully", async () => {
    const result = await taskCreatorTool.execute(
      testInput,
      testContext,
    );

    expect(result.id).toBe(testTask.id);
    expect(result.title).toBe(testTask.title);
    expect(result.priority).toBe("high");
    expect(result.status).toBe("pending");
  });

  it("should execute database operations through withUser", async () => {
    await taskCreatorTool.execute(testInput, testContext);

    expect(withUser).toHaveBeenCalledWith(
      testContext.userId,
      expect.any(Function),
    );
  });

  it("should associate the task with a customer", async () => {
    await taskCreatorTool.execute(testInput, testContext);

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          workspace_id: testInput.workspaceId,
          customer_id: testInput.customerId,
        }),
      }),
    );
  });

  it("should use the authenticated user as task creator", async () => {
    await taskCreatorTool.execute(testInput, testContext);

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          created_by: testContext.userId,
        }),
      }),
    );
  });

  it("should create a task without an optional customer", async () => {
    const taskWithoutCustomer = {
      ...testTask,
      customer_id: null,
    };

    mockCreate.mockResolvedValue(taskWithoutCustomer);

    const input = {
      workspaceId: testInput.workspaceId,
      title: "Prepare business proposal",
      priority: "medium" as const,
    };

    const result = await taskCreatorTool.execute(
      input,
      testContext,
    );

    expect(result.customerId).toBeNull();

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          customer_id: null,
        }),
      }),
    );
  });

  it("should support a due date", async () => {
    const dueAt = "2026-12-10T10:00:00.000Z";

    await taskCreatorTool.execute(
      {
        ...testInput,
        dueAt,
      },
      testContext,
    );

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          due_at: new Date(dueAt),
        }),
      }),
    );
  });

  it("should reject invalid task input", async () => {
    await expect(
      taskCreatorTool.inputSchema.parseAsync({
        workspaceId: "invalid-id",
        title: "",
        priority: "urgent",
      }),
    ).rejects.toThrow();

    expect(withUser).not.toHaveBeenCalled();
  });

  it("should apply the default medium priority", async () => {
    const parsedInput = taskCreatorTool.inputSchema.parse({
      workspaceId: testInput.workspaceId,
      title: "Review customer requirements",
    });

    expect(parsedInput.priority).toBe("medium");

    const result = await taskCreatorTool.execute(
      parsedInput,
      testContext,
    );

    expect(result.priority).toBe("high");
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          priority: "medium",
        }),
      }),
    );
  });

  it("should propagate database errors", async () => {
    mockCreate.mockRejectedValue(
      new Error("Database connection failed"),
    );

    await expect(
      taskCreatorTool.execute(testInput, testContext),
    ).rejects.toThrow("Database connection failed");
  });
});