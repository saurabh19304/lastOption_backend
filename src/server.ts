import { buildApp } from '@/app';
import { loadEnv } from '@/config/env';

const SHUTDOWN_TIMEOUT_MS = 10_000;

async function main(): Promise<void> {
  const env = loadEnv();
  const app = await buildApp({ env });

  let shuttingDown = false;

  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    app.log.info({ signal }, 'Shutting down server');

    const forceTimer = setTimeout(() => {
      app.log.error('Forced shutdown after timeout');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceTimer.unref();

    try {
      await app.close();
      clearTimeout(forceTimer);
      process.exit(0);
    } catch (err) {
      clearTimeout(forceTimer);
      app.log.error({ err }, 'Error during graceful shutdown');
      process.exit(1);
    }
  };

  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  try {
    // Warm up Redis before accepting HTTP traffic so @fastify/rate-limit never hits a cold socket.
    if (app.redis && app.redis.client.status === 'wait') {
      await app.redis.client.connect().catch((err: unknown) => {
        app.log.warn({ err }, 'Redis warm-up failed; continuing without waiting');
      });
    }
    await app.listen({ host: env.HOST, port: env.PORT });
  } catch (err) {
    app.log.fatal({ err }, 'Failed to start server');
    await app.close();
    process.exit(1);
  }
}

void main();
