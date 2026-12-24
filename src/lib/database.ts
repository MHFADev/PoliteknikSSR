// Konfigurasi database: Neon Postgres via DATABASE_URL,
// demo in-memory via PKL_DEMO_MODE=1, selain itu mode setup.
export { getDbMode, isDemoMode, SETUP_MESSAGE, type DbMode } from "./db/mode";
