export const EMBEDDING_DIMENSIONS = 384;

export interface EmbeddingProvider {
  readonly modelName: string;
  readonly dimensions: number;
  embedText(text: string): Promise<number[]>;
  embedBatch(texts: string[]): Promise<number[][]>;
}
