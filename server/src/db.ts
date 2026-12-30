import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';

const { Pool, types } = pg;

// node-postgres returns NUMERIC/DECIMAL columns (balance, available_balance,
// amount, ...) as strings by default, since they can exceed JS float
// precision. Our amounts fit safely in a double, and the frontend expects
// real numbers (it does arithmetic like `accounts.reduce((s,a) => s + a.balance, 0)`,
// which silently string-concatenates instead of summing if left as strings).
// OID 1700 = NUMERIC.
types.setTypeParser(1700, (val: string) => parseFloat(val));

export interface DbResult<T = any> {
  rows: T[];
  rowCount?: number | null;
}

export interface DbClient {
  query<T = any>(text: string, params?: unknown[]): Promise<DbResult<T>>;
  release(): void;
}

interface Backend {
  query<T = any>(text: string, params?: unknown[]): Promise<DbResult<T>>;
  connect(): Promise<DbClient>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

class PgBackend implements Backend {
  constructor(private readonly pool: pg.Pool) {}

  query<T = any>(text: string, params?: unknown[]) {
    return this.pool.query(text, params) as unknown as Promise<DbResult<T>>;
  }

  connect() {
    return this.pool.connect() as unknown as Promise<DbClient>;
  }

  async exec(sql: string) {
    await this.pool.query(sql);
  }

  async close() {
    await this.pool.end();
  }
}

const NUMERIC_PARSERS = { 1700: (value: string) => parseFloat(value) };

// PGlite is a single-connection Postgres. Serialize access so a transaction
// started by one request cannot interleave with another request's queries.
class PgliteBackend implements Backend {
  private tail: Promise<void> = Promise.resolve();

  constructor(private readonly db: PGlite) {}

  private async acquire(): Promise<() => void> {
    const previous = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    return release;
  }

  async query<T = any>(text: string, params?: unknown[]) {
    const release = await this.acquire();
    try {
      return await this.db.query(text, params, { parsers: NUMERIC_PARSERS }) as unknown as DbResult<T>;
    } finally {
      release();
    }
  }

  async connect(): Promise<DbClient> {
    const release = await this.acquire();
    return {
      query: <T = any>(text: string, params?: unknown[]) =>
        this.db.query(text, params, { parsers: NUMERIC_PARSERS }) as unknown as Promise<DbResult<T>>,
      release,
    };
  }

  async exec(sql: string) {
    const release = await this.acquire();
    try {
      await this.db.exec(sql);
    } finally {
      release();
    }
  }

  async close() {
    await this.db.close();
  }
}

let backendPromise: Promise<Backend> | null = null;

async function createBackend(): Promise<Backend> {
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl) {
    const pool = new Pool({ connectionString: databaseUrl, max: 10, connectionTimeoutMillis: 5000 });
    pool.on('error', (err) => {
      // eslint-disable-next-line no-console
      console.error('Unexpected Postgres pool error', err);
    });
    try {
      await pool.query('select 1');
      // eslint-disable-next-line no-console
      console.log('Database: connected to DATABASE_URL');
      return new PgBackend(pool);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('Database: DATABASE_URL is unreachable; falling back to embedded PGlite', err);
      await pool.end().catch(() => {});
    }
  } else {
    // eslint-disable-next-line no-console
    console.warn('Database: DATABASE_URL is not set; using embedded PGlite');
  }

  const dataDir = process.env.PGLITE_DATA_DIR || path.join(process.cwd(), '.data', 'pglite');
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new PGlite(dataDir);
  await db.query('select 1');
  // eslint-disable-next-line no-console
  console.log(`Database: embedded PGlite ready at ${dataDir}`);
  return new PgliteBackend(db);
}

function getBackend(): Promise<Backend> {
  if (!backendPromise) backendPromise = createBackend();
  return backendPromise;
}

export const pool = {
  query: async <T = any>(text: string, params?: unknown[]) =>
    (await getBackend()).query<T>(text, params),
  connect: async () => (await getBackend()).connect(),
  exec: async (sql: string) => (await getBackend()).exec(sql),
  close: async () => {
    if (backendPromise) await (await backendPromise).close();
  },
};
