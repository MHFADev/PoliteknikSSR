// Cek env terisi atau tidak TANPA mencetak nilai secret.
import { config } from "dotenv";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, "../.env.local") });

for (const key of [
  "DATABASE_URL", "PKL_DEMO_MODE", "SESSION_SECRET", "QR_SIGNING_SECRET",
  "NEXT_PUBLIC_GOOGLE_CLIENT_ID", "STORAGE_PROVIDER",
  "GITHUB_TOKEN", "GITHUB_OWNER", "GITHUB_REPO",
  "S3_ENDPOINT", "S3_BUCKET", "MAIL_WEBHOOK_URL", "DISCORD_REPORT_WEBHOOK",
]) {
  console.log(`${key}: ${process.env[key] ? "terisi" : "kosong"}`);
}
if (process.env.GITHUB_OWNER && process.env.GITHUB_REPO) {
  console.log(`Repo aset GitHub: ${process.env.GITHUB_OWNER}/${process.env.GITHUB_REPO}`);
}
