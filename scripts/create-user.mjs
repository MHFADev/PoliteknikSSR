/**
 * Buat akun langsung di Neon (bootstrap owner/admin pertama).
 * Pemakaian:
 *   DATABASE_URL=postgresql://... node scripts/create-user.mjs \
 *     "Nama Lengkap" email@contoh.com password123 owner
 * Role: siswa | pembimbing | admin | owner | root (default siswa).
 * Akun lahir approved + profile_completed (jalur admin resmi).
 * Skema kanonis: users (email+password_hash) + profiles (role PKL)
 * ditulis dalam SATU transaksi; email yang sudah ada diperbarui.
 */
import pg from "pg";
import bcrypt from "bcryptjs";
import { config } from "dotenv";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, "../.env.local") });

const [, , fullName, email, password, role = "siswa"] = process.argv;
if (!fullName || !email || !password) {
  console.error('Pemakaian: node scripts/create-user.mjs "Nama Lengkap" email@contoh.com password123 [role]');
  process.exit(1);
}
if (!["siswa", "pembimbing", "admin", "owner", "root"].includes(role)) {
  console.error("Role tidak valid. Gunakan: siswa | pembimbing | admin | owner | root");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL belum diisi (connection string Neon).");
  process.exit(1);
}
if (password.length < 6) {
  console.error("Password minimal 6 karakter.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const hash = await bcrypt.hash(password, 12);
  await client.query("BEGIN");
  const { rows } = await client.query(
    `INSERT INTO public.users
       (email, password_hash, password_algo, must_reset_password, is_active)
     VALUES ($1, $2, 'bcrypt', false, true)
     ON CONFLICT (lower(email)) DO UPDATE
       SET password_hash = EXCLUDED.password_hash,
           password_algo = 'bcrypt',
           must_reset_password = false,
           is_active = true,
           failed_login_count = 0,
           locked_until = NULL
     RETURNING id`,
    [email.trim().toLowerCase(), hash]
  );
  await client.query(
    `INSERT INTO public.profiles
       (id, full_name, role, approved, profile_completed)
     VALUES ($1, $2, $3, true, true)
     ON CONFLICT (id) DO UPDATE
       SET full_name = EXCLUDED.full_name,
           role = EXCLUDED.role,
           approved = true,
           profile_completed = true`,
    [rows[0].id, fullName, role]
  );
  await client.query("COMMIT");
  console.log(`Berhasil membuat/memperbarui akun ${role}: ${email} (id: ${rows[0].id})`);
} catch (err) {
  await client.query("ROLLBACK").catch(() => {});
  throw err;
} finally {
  await client.end();
}
