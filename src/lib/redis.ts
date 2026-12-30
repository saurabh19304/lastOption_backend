import Redis from 'ioredis';

const HEALTH_TIMEOUT_MS = 2_000;

export interface RedisClient {
  client: Redis;
  checkRedisHealth: () => Promise<boolean>;
  closeRedis: () => Promise<void>;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export function createRedis(redisUrl: string): RedisClient {
  const client = new Redis(redisUrl, {
    // Connect eagerly and queue commands during handshake so first-request cache GET/SET works
    // even before /health/ready is called.
    lazyConnect: false,
    maxRetriesPerRequest: 3,
    enableOfflineQueue: true,
    connectTimeout: 5_000,
    commandTimeout: 2_000,
  });

  // Prevent unhandled error event spam; outages surface via health checks and cache fallbacks.
  client.on('error', () => {});

  async function checkRedisHealth(): Promise<boolean> {
    try {
      if (client.status === 'wait') {
        await withTimeout(client.connect(), HEALTH_TIMEOUT_MS, 'redis connect');
      }
      const pong = await withTimeout(client.ping(), HEALTH_TIMEOUT_MS, 'redis ping');
      return pong === 'PONG';
    } catch {
      return false;
    }
  }

  async function closeRedis(): Promise<void> {
    if (client.status === 'end' || client.status === 'wait') {
      client.disconnect();
      return;
    }
    try {
      await withTimeout(client.quit(), 3_000, 'redis quit');
    } catch {
      client.disconnect();
    }
  }

  return { client, checkRedisHealth, closeRedis };
}
