import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres, { type Sql } from 'postgres';
import * as schema from '@/db/schema';

const HEALTH_TIMEOUT_MS = 2_000;

export interface DbClient {
  sql: Sql;
  orm: PostgresJsDatabase<typeof schema>;
  checkDbHealth: () => Promise<boolean>;
  closeDb: () => Promise<void>;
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

export function createDb(databaseUrl: string): DbClient {
  const sql = postgres(databaseUrl, {
    max: 10,
    idle_timeout: 20,
    connect_timeout: 5,
  });

  const orm = drizzle(sql, { schema });

  async function checkDbHealth(): Promise<boolean> {
    try {
      await withTimeout(sql`SELECT 1`, HEALTH_TIMEOUT_MS, 'postgres health check');
      return true;
    } catch {
      return false;
    }
  }

  async function closeDb(): Promise<void> {
    await sql.end({ timeout: 5 });
  }

  return { sql, orm, checkDbHealth, closeDb };
}
