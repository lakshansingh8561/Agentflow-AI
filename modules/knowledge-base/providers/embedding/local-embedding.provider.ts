import "server-only";

import {
  pipeline,
  type FeatureExtractionPipeline,
} from "@huggingface/transformers";

import {
  EMBEDDING_DIMENSIONS,
  type EmbeddingProvider,
} from "@/modules/knowledge-base/providers/embedding/embedding.interface";

const DEFAULT_LOCAL_EMBEDDING_MODEL =
  process.env.EMBEDDING_MODEL?.trim() || "Xenova/all-MiniLM-L6-v2";

let extractorPromise: Promise<FeatureExtractionPipeline> | null = null;

async function getExtractor(
  modelName: string,
): Promise<FeatureExtractionPipeline> {
  if (!extractorPromise) {
    extractorPromise = (
      pipeline("feature-extraction", modelName) as Promise<FeatureExtractionPipeline>
    ).catch((error) => {
      extractorPromise = null;
      throw error;
    });
  }

  return extractorPromise;
}

/**
 * Local embedding provider powered by `@huggingface/transformers`
 * using `Xenova/all-MiniLM-L6-v2` (384 dimensions).
 */
export class LocalEmbeddingProvider implements EmbeddingProvider {
  public readonly modelName: string;
  public readonly dimensions = EMBEDDING_DIMENSIONS;

  constructor(modelName: string = DEFAULT_LOCAL_EMBEDDING_MODEL) {
    this.modelName = modelName;
  }

  public async embedText(text: string): Promise<number[]> {
    const [vector] = await this.embedBatch([text]);
    if (!vector) {
      throw new Error("Embedding provider returned no vector.");
    }
    return vector;
  }

  public async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const extractor = await getExtractor(this.modelName);
    const output = await extractor(texts, {
      pooling: "mean",
      normalize: true,
    });

    const vectors = output.tolist() as number[][];

    if (!Array.isArray(vectors) || vectors.length !== texts.length) {
      throw new Error(
        `Expected ${texts.length} embeddings from ${this.modelName}, received ${Array.isArray(vectors) ? vectors.length : 0}.`,
      );
    }

    return vectors;
  }
}

export const localEmbeddingProvider = new LocalEmbeddingProvider();
