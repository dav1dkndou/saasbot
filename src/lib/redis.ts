import { logger } from './logger';
import Redis from 'ioredis';

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const REDIS_PASSWORD = process.env.REDIS_PASSWORD || undefined;
const REDIS_KEY_PREFIX = process.env.REDIS_KEY_PREFIX || 'saas2:';

let redisClient: Redis | null = null;
let connectionAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 10;

function getReconnectDelay(attempt: number): number | null {
  connectionAttempts = attempt;

  if (attempt > MAX_RECONNECT_ATTEMPTS) {
    logger.error(`[Redis] Max reconnection attempts (${MAX_RECONNECT_ATTEMPTS}) reached`);
    return null;
  }

  const delay = Math.min(attempt * 200, 2000);
  logger.dev(`[Redis] Reconnecting in ${delay}ms (attempt ${attempt})`);
  return delay;
}

function bindRedisEvents(client: Redis): void {
  client.on('connect', () => {
    logger.dev('[Redis] Connected successfully');
    connectionAttempts = 0;
  });

  client.on('error', (error) => {
    logger.error('[Redis] Connection error:', error.message);
  });

  client.on('close', () => {
    logger.dev('[Redis] Connection closed');
  });
}

function createRedisClient(): Redis {
  const client = new Redis(REDIS_URL, {
    password: REDIS_PASSWORD,
    keyPrefix: REDIS_KEY_PREFIX,
    maxRetriesPerRequest: 3,
    retryStrategy: getReconnectDelay,
    lazyConnect: true
  });

  bindRedisEvents(client);
  return client;
}

export function getRedisClient(): Redis | null {
  if (redisClient) {
    return redisClient;
  }

  try {
    redisClient = createRedisClient();

    return redisClient;
  } catch (error) {
    logger.error('[Redis] Failed to create client:', error);
    return null;
  }
}

export async function disconnectRedis(): Promise<void> {
  if (redisClient) {
    await redisClient.quit();
    redisClient = null;
    logger.dev('[Redis] Disconnected');
  }
}

export async function isRedisHealthy(): Promise<boolean> {
  try {
    const client = getRedisClient();
    if (!client) return false;

    const pong = await client.ping();
    return pong === 'PONG';
  } catch {
    return false;
  }
}

export function getRedisStatus(): {
  connected: boolean;
  connectionAttempts: number;
  maxAttempts: number;
} {
  return {
    connected: redisClient?.status === 'ready',
    connectionAttempts,
    maxAttempts: MAX_RECONNECT_ATTEMPTS
  };
}

export default getRedisClient;
