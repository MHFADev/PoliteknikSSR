/*
 * pool.ts — Pool pg untuk Neon Postgres (server-only).
 *
 * Neon serverless-compatible dari sisi aplikasi Next.js:
 * - Pakai connection string POOLED Neon (host *-pooler) di DATABASE_URL.
 * - Pool kecil (max 10) + idle timeout pendek: aman untuk banyak
 *   instance serverless yang masing-masing membuka pool sendiri.
 * - SSL: Neon mewajibkan TLS; sslmode=require/verify-full di URL
 *   dihormati pg. Bila URL tidak menyebut sslmode dan host bukan
 *   localhost, paksa ssl { rejectUnauthorized: true }.
 * - Pool disimpan di globalThis agar hot-reload dev tidak membocorkan
 *   pool baru tiap reload.
 *
 * Tidak pakai @neondatabase/serverless: driver HTTP-nya tidak mendukung
 * transaksi interaktif multi-statement yang dipakai repository, dan pg
 * (pin exact di package.json) sudah cukup lewat pooled endpoint.
 */

import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";
import { getDbMode, SETUP_MESSAGE } from "./mode";

const globalForPool = globalThis as unknown as { __pklPool?: Pool };

export function getPool(): Pool {
  if (!globalForPool.__pklPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error(`[Neon] ${SETUP_MESSAGE}`);

    let ssl: { rejectUnauthorized: boolean } | undefined;
    try {
      const parsed = new URL(url);
      const sslmode = parsed.searchParams.get("sslmode");
      const isLocal = ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname);
      if (!sslmode && !isLocal) ssl = { rejectUnauthorized: true };
    } catch {
      // URL tidak valid: biarkan pg yang melaporkan error aslinya.
    }

    const pool = new Pool({
      connectionString: url,
      ssl,
      max: 10,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      // Neon pooled (PgBouncer transaction mode): jangan pakai
      // prepared statement bernama; pg default tidak memakainya.
      application_name: "politeknik-ssr-pkl",
    });
    pool.on("error", (err) => {
      console.error("[Neon] Pool error:", err.message);
    });
    globalForPool.__pklPool = pool;
  }
  return globalForPool.__pklPool;
}

export async function query<T extends QueryResultRow = any>(
  text: string,
  params?: any[]
): Promise<QueryResult<T>> {
  if (getDbMode() === "demo") {
    // Repository raw-SQL tidak jalan di demo; jalur demo memakai
    // query builder in-memory (lib/db/table.ts). Error jelas, bukan diam.
    throw new Error(
      "[Demo] Query SQL mentah tidak tersedia di mode demo. " +
        "Gunakan DATABASE_URL Neon untuk jalur ini."
    );
  }
  return getPool().query<T>(text, params);
}

export async function getClient(): Promise<PoolClient> {
  return getPool().connect();
}

export async function transaction<T>(
  callback: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getClient();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (globalForPool.__pklPool) {
    await globalForPool.__pklPool.end();
    globalForPool.__pklPool = undefined;
  }
}
