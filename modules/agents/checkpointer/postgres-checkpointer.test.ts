
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  process.env.LANGGRAPH_CHECKPOINT_DATABASE_URL =
    "postgresql://test:test@localhost:5432/test";

  const mockSetup = vi.fn();
  const mockPoolInstance = {
    on: vi.fn(),
  };

  const MockPool = vi.fn().mockImplementation(() => mockPoolInstance);

  const MockPostgresSaver = vi.fn().mockImplementation(() => ({
    setup: mockSetup,
  }));

  return {
    mockSetup,
    mockPoolInstance,
    MockPool,
    MockPostgresSaver,
  };
});

vi.mock("server-only", () => ({}));

vi.mock("pg", () => ({
  Pool: mocks.MockPool,
}));

vi.mock("@langchain/langgraph-checkpoint-postgres", () => ({
  PostgresSaver: mocks.MockPostgresSaver,
}));

describe("Postgres Checkpointer", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();

    mocks.mockSetup.mockReset();
    mocks.mockSetup.mockResolvedValue(undefined);
  });

  it("should initialize the checkpointer", async () => {
    const { postgresCheckpointer, setupPostgresCheckpointer } =
      await import("./postgres-checkpointer");

    expect(postgresCheckpointer).toBeDefined();

    expect(mocks.MockPool).toHaveBeenCalledOnce();
    expect(mocks.mockPoolInstance.on).toHaveBeenCalledWith(
      "error",
      expect.any(Function),
    );

    expect(mocks.MockPostgresSaver).toHaveBeenCalledWith(
      mocks.mockPoolInstance,
      undefined,
      { schema: "agentflow_checkpoints" },
    );

    await setupPostgresCheckpointer();

    expect(mocks.mockSetup).toHaveBeenCalledOnce();
  });

  it("should share one setup promise across concurrent calls", async () => {
    let resolveSetup!: () => void;

    mocks.mockSetup.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSetup = resolve;
        }),
    );

    const { setupPostgresCheckpointer } =
      await import("./postgres-checkpointer");

    const firstCall = setupPostgresCheckpointer();
    const secondCall = setupPostgresCheckpointer();

    expect(firstCall).toBe(secondCall);
    expect(mocks.mockSetup).toHaveBeenCalledOnce();

    resolveSetup();

    await Promise.all([firstCall, secondCall]);
  });

  it("should allow setup to retry after a failure", async () => {
    mocks.mockSetup
      .mockRejectedValueOnce(new Error("Database unavailable"))
      .mockResolvedValueOnce(undefined);

    const { setupPostgresCheckpointer } =
      await import("./postgres-checkpointer");

    await expect(setupPostgresCheckpointer()).rejects.toThrow(
      "Database unavailable",
    );

    await expect(setupPostgresCheckpointer()).resolves.toBeUndefined();

    expect(mocks.mockSetup).toHaveBeenCalledTimes(2);
  });
});
