/*
 * accounts.ts — Akun kanonis Neon bersama (users + profiles PKL).
 * ===============================================================
 * Skema kanonis (subset db/neon-schema.sql, nama/kolom persis induk
 * neon-migration: users, sessions, oauth_accounts,
 * password_reset_tokens, login_attempts):
 *   - users    : SATU identitas bersama antar-app (email +
 *                password_hash + status login). Bukan milik PKL saja.
 *   - profiles : profil PKL saja, profiles.id FK users(id). Role,
 *                approved, metadata, profile_completed di sini.
 *                TIDAK ada email/password_hash/subject OAuth di profiles
 *                (subject Google di oauth_accounts).
 *   - oauth_accounts / sessions / password_reset_tokens /
 *     login_attempts: FK ke users(id). Sesi ditandai app='pkl'
 *     karena tabel sessions dipakai bersama app lain.
 *
 * Semua penulisan yang menyentuh users+profiles (+oauth) lewat modul
 * ini dan TRANSAKSIONAL: Neon = BEGIN/COMMIT satu client pg; demo =
 * snapshot in-memory yang di-rollback bila ada langkah gagal, jadi
 * tidak pernah lahir users tanpa profiles (atau sebaliknya) dari
 * jalur register/Google/admin.
 */

import { createDbClient } from "@/lib/db/table";
import { getDbMode, SETUP_MESSAGE } from "@/lib/db/mode";
import { getDemoTables, type DemoRow } from "@/lib/db/demo-store";
import { transaction } from "@/lib/db/pool";

export const APP_ID = "pkl";
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MS = 15 * 60 * 1000;

export interface ProfileInput {
  full_name?: string;
  role?: string;
  identity_number?: string | null;
  instansi?: string | null;
  school_name?: string | null;
  kelas?: string | null;
  jurusan_id?: string | null;
  periode?: string | null;
  avatar_url?: string | null;
  approved?: boolean;
  profile_completed?: boolean;
  metadata?: Record<string, any>;
}

export interface OAuthInput {
  provider: string; // 'google'
  provider_subject: string;
  email?: string | null;
}

/** Baris gabungan profiles + identitas users (email dari users). */
export type Account = DemoRow & {
  id: string;
  email: string;
  password_hash: string | null;
  password_algo: string | null;
  must_reset_password: boolean;
  is_active: boolean;
  failed_login_count: number;
  locked_until: string | null;
  email_verified_at: string | null;
  last_login_at: string | null;
};

const PROFILE_COLUMNS = [
  "full_name", "role", "identity_number", "instansi", "school_name", "kelas",
  "jurusan_id", "periode", "avatar_url", "approved",
  "profile_completed", "metadata",
] as const;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function profileValues(input: ProfileInput): DemoRow {
  return {
    full_name: input.full_name?.trim() || "Pengguna Baru",
    role: input.role || "siswa",
    identity_number: input.identity_number ?? null,
    instansi: input.instansi ?? null,
    school_name: input.school_name ?? null,
    kelas: input.kelas ?? null,
    jurusan_id: input.jurusan_id ?? null,
    periode: input.periode ?? null,
    avatar_url: input.avatar_url ?? null,
    approved: input.approved ?? false,
    profile_completed: input.profile_completed ?? false,
    metadata: input.metadata ?? {},
  };
}

function mergeAccount(user: DemoRow, profile: DemoRow): Account {
  return {
    ...profile,
    id: user.id,
    email: user.email,
    password_hash: user.password_hash ?? null,
    password_algo: user.password_algo ?? null,
    must_reset_password: user.must_reset_password ?? true,
    is_active: user.is_active ?? true,
    failed_login_count: user.failed_login_count ?? 0,
    locked_until: user.locked_until ?? null,
    email_verified_at: user.email_verified_at ?? null,
    last_login_at: user.last_login_at ?? null,
    // created_at/updated_at tetap milik profiles (semantik lama UI).
  } as Account;
}

function uniqueError(what: string): Error & { code: string } {
  return Object.assign(
    new Error(`duplicate key value violates unique constraint (${what})`),
    { code: "23505" }
  );
}

/** Jalankan mutasi demo secara atomik: gagal = snapshot dipulihkan. */
function demoAtomic<T>(fn: () => T): T {
  const tables = getDemoTables();
  const snapshot = structuredClone(tables);
  try {
    return fn();
  } catch (err) {
    for (const key of Object.keys(tables)) delete tables[key];
    Object.assign(tables, snapshot);
    throw err;
  }
}

function ensureMode(): "neon" | "demo" {
  const mode = getDbMode();
  if (mode === "setup") throw new Error(SETUP_MESSAGE);
  return mode;
}

// ---------------------------------------------------------------
// Baca
// ---------------------------------------------------------------

/** Baris users mentah (tanpa profiles), atau null. Server-only. */
export async function getUserRowByEmail(email: string): Promise<DemoRow | null> {
  if (getDbMode() === "setup") return null;
  const db = createDbClient();
  const { data } = await db.from("users").select("*")
    .eq("email", normalizeEmail(email)).maybeSingle();
  return data ?? null;
}

export async function getAccountById(userId: string): Promise<Account | null> {
  if (getDbMode() === "setup") return null;
  const db = createDbClient();
  const [{ data: user }, { data: profile }] = await Promise.all([
    db.from("users").select("*").eq("id", userId).maybeSingle(),
    db.from("profiles").select("*").eq("id", userId).maybeSingle(),
  ]);
  if (!user || !profile) return null;
  return mergeAccount(user, profile);
}

export async function getAccountByEmail(email: string): Promise<Account | null> {
  const user = await getUserRowByEmail(email);
  if (!user) return null;
  const db = createDbClient();
  const { data: profile } = await db.from("profiles").select("*")
    .eq("id", user.id).maybeSingle();
  // User bersama tanpa profil PKL (mis. hanya inventaris) bukan akun
  // PKL: login PKL menolaknya seperti email tak dikenal.
  if (!profile) return null;
  return mergeAccount(user, profile);
}

export async function getAccountByOAuth(
  provider: string,
  providerSubject: string
): Promise<Account | null> {
  if (getDbMode() === "setup") return null;
  const db = createDbClient();
  const { data: oauth } = await db.from("oauth_accounts").select("user_id")
    .eq("provider", provider).eq("provider_subject", providerSubject)
    .maybeSingle();
  if (!oauth) return null;
  return getAccountById(oauth.user_id);
}

// ---------------------------------------------------------------
// Buat akun (users + profiles [+ oauth]) — transaksional
// ---------------------------------------------------------------

export interface CreateAccountInput {
  email: string;
  /** null = akun OAuth-only; must_reset_password lalu true. */
  passwordHash: string | null;
  emailVerifiedAt?: string | null;
  profile: ProfileInput;
  oauth?: OAuthInput;
}

export async function createAccount(input: CreateAccountInput): Promise<Account> {
  const mode = ensureMode();
  const email = normalizeEmail(input.email);
  const profile = profileValues(input.profile);
  const passwordAlgo = input.passwordHash ? "bcrypt" : null;
  const mustReset = !input.passwordHash;

  if (mode === "demo") {
    return demoAtomic(() => {
      const tables = getDemoTables();
      const now = new Date().toISOString();
      if ((tables.users ?? []).some((u) => u.email === email)) {
        throw uniqueError("email");
      }
      if (input.oauth && (tables.oauth_accounts ?? []).some(
        (o) => o.provider === input.oauth!.provider &&
          o.provider_subject === input.oauth!.provider_subject
      )) {
        throw uniqueError("provider,provider_subject");
      }
      const user: DemoRow = {
        id: crypto.randomUUID(),
        email,
        password_hash: input.passwordHash,
        password_algo: passwordAlgo,
        must_reset_password: mustReset,
        email_verified_at: input.emailVerifiedAt ?? null,
        is_active: true,
        failed_login_count: 0,
        locked_until: null,
        last_login_at: null,
        legacy_supabase_user_id: null,
        created_at: now,
        updated_at: now,
      };
      const profileRow: DemoRow = {
        id: user.id, ...profile, created_at: now, updated_at: now,
      };
      (tables.users ??= []).push(user);
      (tables.profiles ??= []).push(profileRow);
      if (input.oauth) {
        (tables.oauth_accounts ??= []).push({
          id: crypto.randomUUID(),
          user_id: user.id,
          provider: input.oauth.provider,
          provider_subject: input.oauth.provider_subject,
          email: input.oauth.email ?? email,
          created_at: now,
          last_login_at: null,
        });
      }
      return mergeAccount(user, profileRow);
    });
  }

  return transaction(async (client) => {
    const { rows: users } = await client.query(
      `INSERT INTO public.users
         (email, password_hash, password_algo, must_reset_password, email_verified_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [email, input.passwordHash, passwordAlgo, mustReset, input.emailVerifiedAt ?? null]
    );
    const user = users[0];
    const { rows: colCheck } = await client.query(
      "SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='profiles' AND column_name='school_name'"
    );
    const cols = colCheck.length ? PROFILE_COLUMNS : PROFILE_COLUMNS.filter((c) => c !== "school_name");
    const { rows: profiles } = await client.query(
      `INSERT INTO public.profiles (id, ${cols.join(", ")})
       VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(", ")}) RETURNING *`,
      [user.id, ...cols.map((c) => serialize(profile[c]))]
    );
    if (input.oauth) {
      await client.query(
        `INSERT INTO public.oauth_accounts (user_id, provider, provider_subject, email)
         VALUES ($1, $2, $3, $4)`,
        [user.id, input.oauth.provider, input.oauth.provider_subject,
         input.oauth.email ?? email]
      );
    }
    return mergeAccount(normalizeDates(user), normalizeDates(profiles[0]));
  });
}

/**
 * User bersama sudah ada (email sama) tapi belum punya profil PKL:
 * buat profiles [+ tautkan oauth] dalam satu transaksi. Dipakai
 * relink Google untuk akun app lain.
 */
export async function attachProfile(
  userId: string,
  profileInput: ProfileInput,
  oauth?: OAuthInput,
  opts?: { emailVerifiedAt?: string }
): Promise<Account> {
  const mode = ensureMode();
  const profile = profileValues(profileInput);

  if (mode === "demo") {
    return demoAtomic(() => {
      const tables = getDemoTables();
      const now = new Date().toISOString();
      const user = (tables.users ?? []).find((u) => u.id === userId);
      if (!user) throw new Error("User tidak ditemukan.");
      if ((tables.profiles ?? []).some((p) => p.id === userId)) {
        throw uniqueError("id");
      }
      const profileRow: DemoRow = {
        id: userId, ...profile, created_at: now, updated_at: now,
      };
      (tables.profiles ??= []).push(profileRow);
      if (oauth) linkOAuthDemo(tables, userId, oauth, now);
      if (opts?.emailVerifiedAt && !user.email_verified_at) {
        user.email_verified_at = opts.emailVerifiedAt;
      }
      return mergeAccount(user, profileRow);
    });
  }

  return transaction(async (client) => {
    const { rows: colCheck } = await client.query(
      "SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='profiles' AND column_name='school_name'"
    );
    const cols = colCheck.length ? PROFILE_COLUMNS : PROFILE_COLUMNS.filter((c) => c !== "school_name");
    const { rows: profiles } = await client.query(
      `INSERT INTO public.profiles (id, ${cols.join(", ")})
       VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(", ")}) RETURNING *`,
      [userId, ...cols.map((c) => serialize(profile[c]))]
    );
    if (oauth) {
      await client.query(
        `INSERT INTO public.oauth_accounts (user_id, provider, provider_subject, email)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (provider, provider_subject)
           DO UPDATE SET user_id = EXCLUDED.user_id, email = EXCLUDED.email`,
        [userId, oauth.provider, oauth.provider_subject, oauth.email ?? null]
      );
    }
    if (opts?.emailVerifiedAt) {
      await client.query(
        `UPDATE public.users
            SET email_verified_at = COALESCE(email_verified_at, $2)
          WHERE id = $1`,
        [userId, opts.emailVerifiedAt]
      );
    }
    const { rows: users } = await client.query(
      "SELECT * FROM public.users WHERE id = $1", [userId]
    );
    return mergeAccount(normalizeDates(users[0]), normalizeDates(profiles[0]));
  });
}

function linkOAuthDemo(
  tables: Record<string, DemoRow[]>,
  userId: string,
  oauth: OAuthInput,
  now: string
): void {
  const rows = (tables.oauth_accounts ??= []);
  const bySubject = rows.find(
    (o) => o.provider === oauth.provider &&
      o.provider_subject === oauth.provider_subject
  );
  if (bySubject) {
    bySubject.user_id = userId;
    bySubject.email = oauth.email ?? bySubject.email;
    return;
  }
  const byUser = rows.find(
    (o) => o.user_id === userId && o.provider === oauth.provider
  );
  if (byUser) {
    byUser.provider_subject = oauth.provider_subject;
    byUser.email = oauth.email ?? byUser.email;
    return;
  }
  rows.push({
    id: crypto.randomUUID(),
    user_id: userId,
    provider: oauth.provider,
    provider_subject: oauth.provider_subject,
    email: oauth.email ?? null,
    created_at: now,
    last_login_at: null,
  });
}

/** Tautkan akun OAuth ke user yang sudah punya profil PKL. */
export async function linkOAuth(
  userId: string,
  oauth: OAuthInput,
  opts?: { emailVerifiedAt?: string; avatarUrlIfEmpty?: string | null }
): Promise<Account> {
  const mode = ensureMode();
  if (mode === "demo") {
    return demoAtomic(() => {
      const tables = getDemoTables();
      const now = new Date().toISOString();
      const user = (tables.users ?? []).find((u) => u.id === userId);
      const profile = (tables.profiles ?? []).find((p) => p.id === userId);
      if (!user || !profile) throw new Error("User tidak ditemukan.");
      linkOAuthDemo(tables, userId, oauth, now);
      if (opts?.emailVerifiedAt && !user.email_verified_at) {
        user.email_verified_at = opts.emailVerifiedAt;
      }
      if (opts?.avatarUrlIfEmpty && !profile.avatar_url) {
        profile.avatar_url = opts.avatarUrlIfEmpty;
      }
      return mergeAccount(user, profile);
    });
  }
  return transaction(async (client) => {
    await client.query(
      `INSERT INTO public.oauth_accounts (user_id, provider, provider_subject, email)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (provider, provider_subject)
         DO UPDATE SET user_id = EXCLUDED.user_id, email = EXCLUDED.email`,
      [userId, oauth.provider, oauth.provider_subject, oauth.email ?? null]
    );
    if (opts?.emailVerifiedAt) {
      await client.query(
        `UPDATE public.users
            SET email_verified_at = COALESCE(email_verified_at, $2)
          WHERE id = $1`,
        [userId, opts.emailVerifiedAt]
      );
    }
    if (opts?.avatarUrlIfEmpty) {
      await client.query(
        `UPDATE public.profiles SET avatar_url = $2
          WHERE id = $1 AND avatar_url IS NULL`,
        [userId, opts.avatarUrlIfEmpty]
      );
    }
    const { rows: users } = await client.query(
      "SELECT * FROM public.users WHERE id = $1", [userId]
    );
    const { rows: profiles } = await client.query(
      "SELECT * FROM public.profiles WHERE id = $1", [userId]
    );
    return mergeAccount(normalizeDates(users[0]), normalizeDates(profiles[0]));
  });
}

// ---------------------------------------------------------------
// Ubah password / profil, hapus akun — transaksional
// ---------------------------------------------------------------

/**
 * Ganti password di users (+ opsional cabut sesi app ini dan/atau
 * patch profiles) dalam satu transaksi. Sesi app lain tidak disentuh.
 */
export async function updateAccountPassword(
  userId: string,
  passwordHash: string,
  opts?: { revokeAppSessions?: boolean; profilePatch?: DemoRow }
): Promise<void> {
  const mode = ensureMode();
  const patch = sanitizeProfilePatch(opts?.profilePatch);

  if (mode === "demo") {
    demoAtomic(() => {
      const tables = getDemoTables();
      const user = (tables.users ?? []).find((u) => u.id === userId);
      if (!user) throw new Error("User tidak ditemukan.");
      user.password_hash = passwordHash;
      user.password_algo = "bcrypt";
      user.must_reset_password = false;
      user.failed_login_count = 0;
      user.locked_until = null;
      user.updated_at = new Date().toISOString();
      if (patch) {
        const profile = (tables.profiles ?? []).find((p) => p.id === userId);
        if (profile) Object.assign(profile, patch);
      }
      if (opts?.revokeAppSessions) {
        for (const s of tables.sessions ?? []) {
          if (s.user_id === userId && s.app === APP_ID && !s.revoked_at) {
            s.revoked_at = new Date().toISOString();
          }
        }
      }
    });
    return;
  }

  await transaction(async (client) => {
    const { rowCount } = await client.query(
      `UPDATE public.users
          SET password_hash = $2, password_algo = 'bcrypt',
              must_reset_password = false, failed_login_count = 0,
              locked_until = NULL
        WHERE id = $1`,
      [userId, passwordHash]
    );
    if (!rowCount) throw new Error("User tidak ditemukan.");
    if (patch) await updateProfileRow(client, userId, patch);
    if (opts?.revokeAppSessions) {
      await client.query(
        `UPDATE public.sessions SET revoked_at = now()
          WHERE user_id = $1 AND app = $2 AND revoked_at IS NULL`,
        [userId, APP_ID]
      );
    }
  });
}

/** Patch profiles saja, atau profiles+password bila keduanya ada. */
export async function updateAccount(
  userId: string,
  input: { passwordHash?: string; profilePatch?: DemoRow }
): Promise<void> {
  const patch = sanitizeProfilePatch(input.profilePatch);
  if (input.passwordHash) {
    await updateAccountPassword(userId, input.passwordHash, { profilePatch: patch ?? undefined });
    return;
  }
  if (!patch) return;
  const mode = ensureMode();
  if (mode === "demo") {
    demoAtomic(() => {
      const profile = (getDemoTables().profiles ?? []).find((p) => p.id === userId);
      if (!profile) throw new Error("User tidak ditemukan.");
      Object.assign(profile, patch);
      profile.updated_at = new Date().toISOString();
    });
    return;
  }
  await transaction(async (client) => {
    await updateProfileRow(client, userId, patch);
  });
}

function sanitizeProfilePatch(patch?: DemoRow): DemoRow | null {
  if (!patch) return null;
  const out: DemoRow = {};
  for (const col of PROFILE_COLUMNS) {
    if (patch[col] !== undefined) out[col] = patch[col];
  }
  return Object.keys(out).length ? out : null;
}

async function updateProfileRow(
  client: { query: (text: string, params?: any[]) => Promise<any> },
  userId: string,
  patch: DemoRow
): Promise<void> {
  const cols = Object.keys(patch);
  const { rowCount } = await client.query(
    `UPDATE public.profiles
        SET ${cols.map((c, i) => `"${c}" = $${i + 2}`).join(", ")}
      WHERE id = $1`,
    [userId, ...cols.map((c) => serialize(patch[c]))]
  );
  if (!rowCount) throw new Error("User tidak ditemukan.");
}

/**
 * Hapus akun: baris users dihapus, FK cascade menghapus profiles,
 * sessions (semua app), oauth_accounts, password_reset_tokens;
 * login_attempts.user_id jadi NULL (jejak audit tetap ada).
 * Ini penghapusan akun bersama — pemanggil admin wajib guard role.
 */
export async function deleteAccount(userId: string): Promise<void> {
  const mode = ensureMode();
  if (mode === "demo") {
    demoAtomic(() => {
      const tables = getDemoTables();
      tables.users = (tables.users ?? []).filter((u) => u.id !== userId);
      tables.profiles = (tables.profiles ?? []).filter((p) => p.id !== userId);
      tables.sessions = (tables.sessions ?? []).filter((s) => s.user_id !== userId);
      tables.oauth_accounts = (tables.oauth_accounts ?? []).filter((o) => o.user_id !== userId);
      tables.password_reset_tokens = (tables.password_reset_tokens ?? [])
        .filter((t) => t.user_id !== userId);
      for (const a of tables.login_attempts ?? []) {
        if (a.user_id === userId) a.user_id = null;
      }
      for (const t of tables.password_reset_tokens ?? []) {
        if (t.created_by === userId) t.created_by = null;
      }
    });
    return;
  }
  await transaction(async (client) => {
    await client.query("DELETE FROM public.users WHERE id = $1", [userId]);
  });
}

// ---------------------------------------------------------------
// Login attempts + lockout (login_attempts, users.failed_*)
// ---------------------------------------------------------------

export async function recordLoginAttempt(input: {
  email: string;
  userId: string | null;
  success: boolean;
  /** true bila akun sedang terkunci: catat saja, jangan perpanjang. */
  alreadyLocked?: boolean;
}): Promise<void> {
  const mode = getDbMode();
  if (mode === "setup") return;
  const email = normalizeEmail(input.email);

  if (mode === "demo") {
    demoAtomic(() => {
      const tables = getDemoTables();
      const now = new Date();
      (tables.login_attempts ??= []).push({
        id: crypto.randomUUID(),
        email,
        user_id: input.userId,
        success: input.success,
        ip_address: null,
        user_agent: null,
        created_at: now.toISOString(),
      });
      if (!input.userId) return;
      const user = (tables.users ?? []).find((u) => u.id === input.userId);
      if (!user) return;
      if (input.success) {
        user.failed_login_count = 0;
        user.locked_until = null;
        user.last_login_at = now.toISOString();
      } else if (!input.alreadyLocked) {
        user.failed_login_count = (user.failed_login_count ?? 0) + 1;
        if (user.failed_login_count >= MAX_FAILED_LOGINS) {
          user.locked_until = new Date(now.getTime() + LOCKOUT_MS).toISOString();
        }
      }
      user.updated_at = now.toISOString();
    });
    return;
  }

  await transaction(async (client) => {
    await client.query(
      `INSERT INTO public.login_attempts (email, user_id, success)
       VALUES ($1, $2, $3)`,
      [email, input.userId, input.success]
    );
    if (!input.userId) return;
    if (input.success) {
      await client.query(
        `UPDATE public.users
            SET failed_login_count = 0, locked_until = NULL,
                last_login_at = now()
          WHERE id = $1`,
        [input.userId]
      );
    } else if (!input.alreadyLocked) {
      await client.query(
        `UPDATE public.users
            SET failed_login_count = failed_login_count + 1,
                locked_until = CASE
                  WHEN failed_login_count + 1 >= $2
                  THEN now() + ($3::int * interval '1 millisecond')
                  ELSE locked_until END
          WHERE id = $1`,
        [input.userId, MAX_FAILED_LOGINS, LOCKOUT_MS]
      );
    }
  });
}

// ---------------------------------------------------------------
// Reset password: token sekali pakai + password users + cabut sesi
// ---------------------------------------------------------------

export async function consumeResetToken(
  tokenHash: string,
  newPasswordHash: string
): Promise<{ userId: string } | { error: string }> {
  const mode = ensureMode();
  const invalid = { error: "Link reset tidak valid atau sudah kedaluwarsa. Minta link baru." };

  if (mode === "demo") {
    return demoAtomic(() => {
      const tables = getDemoTables();
      const row = (tables.password_reset_tokens ?? []).find(
        (t) => t.token_hash === tokenHash
      );
      if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
        return invalid;
      }
      const user = (tables.users ?? []).find((u) => u.id === row.user_id);
      if (!user) return invalid;
      user.password_hash = newPasswordHash;
      user.password_algo = "bcrypt";
      user.must_reset_password = false;
      user.failed_login_count = 0;
      user.locked_until = null;
      user.updated_at = new Date().toISOString();
      row.used_at = new Date().toISOString();
      for (const s of tables.sessions ?? []) {
        if (s.user_id === row.user_id && s.app === APP_ID && !s.revoked_at) {
          s.revoked_at = new Date().toISOString();
        }
      }
      return { userId: row.user_id };
    });
  }

  return transaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, user_id, expires_at, used_at
         FROM public.password_reset_tokens
        WHERE token_hash = $1 FOR UPDATE`,
      [tokenHash]
    );
    const row = rows[0];
    if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
      return invalid;
    }
    await client.query(
      `UPDATE public.users
          SET password_hash = $2, password_algo = 'bcrypt',
              must_reset_password = false, failed_login_count = 0,
              locked_until = NULL
        WHERE id = $1`,
      [row.user_id, newPasswordHash]
    );
    await client.query(
      "UPDATE public.password_reset_tokens SET used_at = now() WHERE id = $1",
      [row.id]
    );
    await client.query(
      `UPDATE public.sessions SET revoked_at = now()
        WHERE user_id = $1 AND app = $2 AND revoked_at IS NULL`,
      [row.user_id, APP_ID]
    );
    return { userId: row.user_id as string };
  });
}

function serialize(v: any): any {
  if (v === undefined) return null;
  if (v !== null && typeof v === "object" && !(v instanceof Date)) {
    return JSON.stringify(v);
  }
  return v;
}

function normalizeDates(row: DemoRow): DemoRow {
  const out: DemoRow = {};
  for (const [k, v] of Object.entries(row ?? {})) {
    out[k] = v instanceof Date ? v.toISOString() : v;
  }
  return out;
}
