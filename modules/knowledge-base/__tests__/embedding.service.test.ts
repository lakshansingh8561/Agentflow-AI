import { describe, expect, it, vi } from "vitest";

import {
  EMBEDDING_DIMENSIONS,
  type EmbeddingProvider,
} from "@/modules/knowledge-base/providers/embedding/embedding.interface";
import {
  EmbeddingService,
  EmbeddingServiceError,
} from "@/modules/knowledge-base/services/embedding.service";

function createFakeVector(seed = 0.1): number[] {
  return Array.from({ length: EMBEDDING_DIMENSIONS }, () => seed);
}

describe("embedding.service", () => {
  it("generates and validates 384-dimensional query embeddings", async () => {
    const provider: EmbeddingProvider = {
      modelName: "Xenova/all-MiniLM-L6-v2",
      dimensions: EMBEDDING_DIMENSIONS,
      embedText: vi.fn().mockResolvedValue(createFakeVector(0.25)),
      embedBatch: vi.fn(),
    };

    const service = new EmbeddingService(provider);
    const vector = await service.embedQuery("What is the refund policy?");

    expect(vector).toHaveLength(384);
    expect(provider.embedText).toHaveBeenCalledWith(
      "What is the refund policy?",
    );
  });

  it("processes large batches in configured sub-batches", async () => {
    const provider: EmbeddingProvider = {
      modelName: "Xenova/all-MiniLM-L6-v2",
      dimensions: EMBEDDING_DIMENSIONS,
      embedText: vi.fn(),
      embedBatch: vi.fn(async (texts: string[]) =>
        texts.map(() => createFakeVector(0.5)),
      ),
    };

    const service = new EmbeddingService(provider, 2);
    const vectors = await service.embedBatch(["one", "two", "three", "four", "five"]);

    expect(vectors).toHaveLength(5);
    expect(provider.embedBatch).toHaveBeenCalledTimes(3);
  });

  it("rejects mismatched dimensions and empty inputs", async () => {
    const provider: EmbeddingProvider = {
      modelName: "Xenova/all-MiniLM-L6-v2",
      dimensions: EMBEDDING_DIMENSIONS,
      embedText: vi.fn().mockResolvedValue([0.1, 0.2]),
      embedBatch: vi.fn(),
    };

    const service = new EmbeddingService(provider);

    await expect(service.embedQuery("   ")).rejects.toThrow(
      EmbeddingServiceError,
    );
    await expect(service.embedQuery("valid query")).rejects.toThrow(
      "Invalid embedding dimension",
    );
  });
});
