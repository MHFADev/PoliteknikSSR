// Kompatibilitas: implementasi pool pindah ke lib/db/pool.
export { getPool, query, getClient, transaction, closePool } from "./db/pool";
