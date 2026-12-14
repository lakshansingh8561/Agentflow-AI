import {
  EMBEDDING_DIMENSIONS,
  type EmbeddingProvider,
} from "@/modules/knowledge-base/providers/embedding/embedding.interface";
import { localEmbeddingProvider } from "@/modules/knowledge-base/providers/embedding/local-embedding.provider";
import type {
  EmbeddedChunk,
  TextChunk,
} from "@/modules/knowledge-base/types/document.types";

const DEFAULT_BATCH_SIZE = 16;

export class EmbeddingServiceError extends Error {
  public readonly code: string;

  constructor(message: string, code = "EMBEDDING_ERROR") {
    super(message);
    this.name = "EmbeddingServiceError";
    this.code = code;
  }
}

/**
 * Validates that an embedding vector has the exact expected dimension
 * and contains only finite numbers.
 */
export function validateEmbeddingVector(
  vector: unknown,
  expectedDimensions: number = EMBEDDING_DIMENSIONS,
): number[] {
  if (!Array.isArray(vector) || vector.length !== expectedDimensions) {
    throw new EmbeddingServiceError(
      `Invalid embedding dimension: expected ${expectedDimensions}, got ${Array.isArray(vector) ? vector.length : "non-array"}.`,
      "INVALID_EMBEDDING_DIMENSIONS",
    );
  }

  for (let i = 0; i < vector.length; i += 1) {
    if (typeof vector[i] !== "number" || !Number.isFinite(vector[i])) {
      throw new EmbeddingServiceError(
        `Invalid non-finite embedding value at index ${i}.`,
        "INVALID_EMBEDDING_VALUE",
      );
    }
  }

  return vector as number[];
}

export class EmbeddingService {
  private readonly provider: EmbeddingProvider;
  private readonly batchSize: number;

  constructor(
    provider: EmbeddingProvider = localEmbeddingProvider,
    batchSize: number = DEFAULT_BATCH_SIZE,
  ) {
    this.provider = provider;
    this.batchSize = batchSize;
  }

  public get modelName(): string {
    return this.provider.modelName;
  }

  public get dimensions(): number {
    return this.provider.dimensions;
  }

  public async embedQuery(text: string): Promise<number[]> {
    const trimmed = text.trim();
    if (!trimmed) {
      throw new EmbeddingServiceError(
        "Cannot generate embedding for empty text.",
        "EMPTY_INPUT",
      );
    }

    try {
      const vector = await this.provider.embedText(trimmed);
      return validateEmbeddingVector(vector, this.provider.dimensions);
    } catch (error) {
      if (error instanceof EmbeddingServiceError) {
        throw error;
      }
      throw new EmbeddingServiceError(
        error instanceof Error
          ? `Embedding generation failed: ${error.message}`
          : "Embedding generation failed.",
        "PROVIDER_ERROR",
      );
    }
  }

  public async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const normalizedTexts = texts.map((t, index) => {
      const trimmed = t.trim();
      if (!trimmed) {
        throw new EmbeddingServiceError(
          `Cannot generate embedding for empty text at index ${index}.`,
          "EMPTY_INPUT",
        );
      }
      return trimmed;
    });

    const allVectors: number[][] = [];

    for (let i = 0; i < normalizedTexts.length; i += this.batchSize) {
      const batch = normalizedTexts.slice(i, i + this.batchSize);

      let batchVectors: number[][];
      try {
        batchVectors = await this.provider.embedBatch(batch);
      } catch (error) {
        if (error instanceof EmbeddingServiceError) {
          throw error;
        }
        throw new EmbeddingServiceError(
          error instanceof Error
            ? `Batch embedding generation failed: ${error.message}`
            : "Batch embedding generation failed.",
          "PROVIDER_ERROR",
        );
      }

      if (batchVectors.length !== batch.length) {
        throw new EmbeddingServiceError(
          `Batch embedding count mismatch: expected ${batch.length}, got ${batchVectors.length}.`,
          "BATCH_COUNT_MISMATCH",
        );
      }

      for (const vector of batchVectors) {
        allVectors.push(
          validateEmbeddingVector(vector, this.provider.dimensions),
        );
      }
    }

    return allVectors;
  }

  public async embedChunks(chunks: TextChunk[]): Promise<EmbeddedChunk[]> {
    if (chunks.length === 0) {
      return [];
    }

    const vectors = await this.embedBatch(chunks.map((c) => c.content));

    return chunks.map((chunk, index) => ({
      ...chunk,
      embedding: vectors[index]!,
    }));
  }
}

export const embeddingService = new EmbeddingService();
