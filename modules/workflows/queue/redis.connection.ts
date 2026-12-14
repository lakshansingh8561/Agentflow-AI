
import "server-only";

import IORedis, { type RedisOptions } from "ioredis";

function getRedisUrl(): string {
  const redisUrl = process.env.REDIS_URL;

  if (!redisUrl) {
    throw new Error(
      "REDIS_URL is not configured. Add REDIS_URL to your environment.",
    );
  }

  return redisUrl;
}

const redisOptions: RedisOptions = {
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
};

export function createRedisConnection(): IORedis {
  return new IORedis(getRedisUrl(), redisOptions);
}
