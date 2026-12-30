/*
 * session.ts — Auth sendiri di atas Neon (pengganti Supabase Auth).
 * ================================================================
 * - Password: bcryptjs (pin exact), cost 12. Hash hanya di users.password_hash (identitas kanonis bersama).
 * - Sesi: token acak 32 byte di cookie httpOnly; tabel sessions
 *   bersama menyimpan SHA-256(token) saja + app='pkl', jadi bocornya
 *   DB tidak memberi sesi valid dan sesi app lain tidak terbaca.
 * - Cookie: httpOnly, sameSite=lax, secure di produksi, path=/,
 *   umur 30 hari. Logout/revoke = update revoked_at (bukan delete,
 *   sama seperti inventaris) + hapus cookie.
 * - Mode demo: sesi tetap di store in-memory yang sama.
 * - Mode setup (tanpa DATABASE_URL): semua fungsi mengembalikan
 *   null/error setup, tidak crash.
 */

import { cookies } from "next/headers";
import { cache } from "react";
import { createHash, createHmac, randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { createDbClient } from "@/lib/db/table";
import { getDbMode, SETUP_MESSAGE } from "@/lib/db/mode";
import {
  APP_ID, getAccountByEmail, getAccountById, getUserRowByEmail,
  recordLoginAttempt, consumeResetToken,
} from "./accounts";

export const SESSION_COOKIE = "pkl_session";
export const CLAIMS_COOKIE = "pkl_claims";

/*
 * Claims cookie bertanda tangan HMAC untuk middleware (edge, tanpa DB):
 * { sub, role, approved, pc (profile_completed), exp }.
 * HANYA untuk routing/redirect. Otorisasi sesungguhnya selalu
 * re-check profiles di layout/guard server, jadi claims basi
 * (mis. baru di-approve) tidak membuka akses — paling jauh user
 * diarahkan ulang oleh layout setelah login ulang/refresh claims
 * lewat /api/me. Secret: SESSION_SECRET (wajib di produksi).
 */
export interface SessionClaims {
  sub: string;
  role: string;
  approved: boolean;
  pc: boolean;
  exp: number;
}

function claimsSecret(): string {
  const secret = process.env.SESSION_SECRET || process.env.QR_SIGNING_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET wajib di produksi");
  return "dev-only-session-secret-ganti-di-produksi";
}
export const SESSION_IDLE_MS = 7 * 24 * 60 * 60 * 1000; // idle 7 hari, absolut 30 hari
export const PASSWORD_MIN_LENGTH = 8;

export function signClaims(claims: SessionClaims): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const sig = createHmac("sha256", claimsSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export async function setClaimsCookieFromProfile(
  userId: string,
  profile: { role: string; approved: boolean; profile_completed: boolean }
): Promise<void> {
  const claims: SessionClaims = {
    sub: userId,
    role: profile.role,
    approved: profile.approved === true,
    pc: profile.profile_completed === true,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_S,
  };
  (await cookies()).set(CLAIMS_COOKIE, signClaims(claims), cookieOptions(SESSION_MAX_AGE_S));
}

export async function refreshClaimsCookie(userId: string): Promise<void> {
  const db = createDbClient();
  const { data: profile } = await db
    .from("profiles")
    .select("role, approved, profile_completed")
    .eq("id", userId)
    .maybeSingle();
  if (!profile) return;
  const claims: SessionClaims = {
    sub: userId,
    role: profile.role,
    approved: profile.approved === true,
    pc: profile.profile_completed === true,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_S,
  };
  (await cookies()).set(CLAIMS_COOKIE, signClaims(claims), cookieOptions(SESSION_MAX_AGE_S));
}
export const SESSION_MAX_AGE_S = 30 * 24 * 60 * 60; // 30 hari
export const BCRYPT_COST = 12;

export interface SessionUser {
  id: string;
  email: string;
  user_metadata: Record<string, any>;
  created_at?: string;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export async function verifyPassword(
  password: string,
  hash: string | null | undefined
): Promise<boolean> {
  if (!hash) return false;
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

/** Buat sesi untuk user + set cookie. Panggil hanya dari server action/route. */
export async function createSession(userId: string): Promise<void> {
  // Rotasi: sesi lama di browser ini dicabut sebelum sesi baru terbit.
  const old = (await cookies()).get(SESSION_COOKIE)?.value;
  if (old) await destroySession();
  const token = newToken();
  const expires = new Date(Date.now() + SESSION_MAX_AGE_S * 1000);
  const db = createDbClient();
  const { error } = await db.from("sessions").insert({
    last_seen_at: new Date().toISOString(),
    user_id: userId,
    app: APP_ID,
    token_hash: hashToken(token),
    expires_at: expires.toISOString(),
  });
  if (error) throw new Error(`Gagal membuat sesi: ${error.message}`);
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(SESSION_MAX_AGE_S));
  await refreshClaimsCookie(userId);
}

/** Cabut sesi dari cookie saat ini (logout): revoked_at, bukan delete. */
export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token && getDbMode() !== "setup") {
    const db = createDbClient();
    await db.from("sessions")
      .update({ revoked_at: new Date().toISOString() })
      .eq("token_hash", hashToken(token)).eq("app", APP_ID)
      .is("revoked_at", null);
  }
  store.set(SESSION_COOKIE, "", cookieOptions(0));
  store.set(CLAIMS_COOKIE, "", cookieOptions(0));
}

/** Paksa logout semua sesi user (admin force-logout / ganti password). */
export async function destroyAllSessions(userId: string): Promise<void> {
  if (getDbMode() === "setup") return;
  const db = createDbClient();
  // Hanya sesi PKL: sesi app lain milik user yang sama tidak dicabut.
  await db.from("sessions")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", userId).eq("app", APP_ID).is("revoked_at", null);
}

/**
 * User dari cookie sesi, atau null. Token mentah tidak pernah
 * dibandingkan langsung: yang dicari hash-nya.
 */
export async function getSessionUserFromCookie(
  token: string | undefined | null
): Promise<SessionUser | null> {
  if (!token || getDbMode() === "setup") return null;
  const db = createDbClient();
  const { data: session } = await db
    .from("sessions")
    .select("user_id, expires_at, revoked_at, last_seen_at, created_at")
    .eq("token_hash", hashToken(token))
    .eq("app", APP_ID)
    .maybeSingle();
  if (!session || session.revoked_at) return null;
  const lastSeen = new Date(session.last_seen_at || session.created_at || 0).getTime();
  if (new Date(session.expires_at).getTime() < Date.now() || Date.now() - lastSeen > SESSION_IDLE_MS) {
    await db.from("sessions")
      .update({ revoked_at: new Date().toISOString() })
      .eq("token_hash", hashToken(token)).eq("app", APP_ID)
      .is("revoked_at", null);
    return null;
  }
  if (Date.now() - lastSeen > 60 * 60 * 1000) {
    await db.from("sessions").update({ last_seen_at: new Date().toISOString() })
      .eq("token_hash", hashToken(token)).eq("app", APP_ID).is("revoked_at", null);
  }
  // Email dari users, metadata dari profiles PKL (satu akun gabungan).
  const account = await getAccountById(session.user_id);
  if (!account || account.is_active === false) return null;
  return {
    id: account.id,
    email: account.email,
    user_metadata: account.metadata ?? {},
    created_at: account.created_at,
  };
}

// Dedupe per request: layout + page + guard dalam satu render
// berbagi satu query sesi, bukan masing-masing query sendiri.
export const getSessionUser = cache(
  async (): Promise<SessionUser | null> => {
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    return getSessionUserFromCookie(token);
  }
);

/**
 * Login email+password. TIDAK memeriksa approved/blocked di sini —
 * itu keputusan pemanggil (signIn repository), sama seperti lama:
 * sesi hanya dibuat pemanggil setelah gerbang lolos.
 */
export async function verifyCredentials(
  email: string,
  password: string
): Promise<{ profile: any | null; error?: string }> {
  if (getDbMode() === "setup") return { profile: null, error: SETUP_MESSAGE };
  const normalized = email.trim().toLowerCase();
  // Identitas+hash dari users, gerbang PKL dari profiles.
  const account = await getAccountByEmail(normalized);
  // Samakan waktu respons kasar untuk email tak dikenal (hindari
  // enumerasi akun lewat timing): tetap jalankan bcrypt dummy.
  const ok = await verifyPassword(
    password,
    account?.password_hash ??
      "$2b$12$Y2V3pqcB6xIx9RdmmGHa8elve7.85G9yhlCi.mu/PSuszT57KN2Zu"
  );
  const locked = !!account?.locked_until &&
    new Date(account.locked_until).getTime() > Date.now();
  const valid = !!account && ok && !locked && account.is_active !== false;
  // Jejak + lockout kanonis (login_attempts, users.failed_login_count).
  await recordLoginAttempt({
    email: normalized,
    userId: account?.id ?? null,
    success: valid,
    alreadyLocked: locked,
  }).catch(() => { /* pencatatan gagal tidak mengubah keputusan login */ });
  if (!valid) {
    return { profile: null, error: "Email atau kata sandi salah. Pastikan email dan password benar." };
  }
  const { password_hash: _hash, ...profile } = account!;
  return { profile };
}

/** Buat token reset password (hash disimpan, mentah dikembalikan sekali). */
export async function createPasswordResetToken(
  email: string
): Promise<{ token: string | null; userId: string | null }> {
  if (getDbMode() === "setup") return { token: null, userId: null };
  const db = createDbClient();
  // Token reset milik users (identitas bersama), bukan profiles.
  const user = await getUserRowByEmail(email);
  if (!user) return { token: null, userId: null };
  const token = newToken();
  // Token lama yang belum dipakai dimatikan: hanya link terbaru berlaku.
  await db.from("password_reset_tokens")
    .update({ used_at: new Date().toISOString() })
    .eq("user_id", user.id).is("used_at", null);
  await db.from("password_reset_tokens").insert({
    user_id: user.id,
    token_hash: hashToken(token),
    expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(), // 1 jam
  });
  return { token, userId: user.id };
}

/** Tukar token reset jadi password baru. Sekali pakai. */
export async function consumePasswordResetToken(
  token: string,
  newPassword: string
): Promise<{ error?: string }> {
  if (!token) return { error: "Token reset tidak valid." };
  if (!newPassword || newPassword.length < PASSWORD_MIN_LENGTH) {
    return { error: `Kata sandi minimal ${PASSWORD_MIN_LENGTH} karakter.` };
  }
  if (getDbMode() === "setup") return { error: SETUP_MESSAGE };
  // Transaksional: users.password_hash + token used + cabut sesi pkl.
  const result = await consumeResetToken(
    hashToken(token), await hashPassword(newPassword)
  );
  return "error" in result ? { error: result.error } : {};
}

/** Merge metadata milik user (settings). Bukan role/approved. */
export async function updateUserMetadata(
  userId: string,
  patch: Record<string, any>
): Promise<{ error?: string }> {
  const db = createDbClient();
  const { data: existing } = await db
    .from("profiles").select("metadata").eq("id", userId).maybeSingle();
  if (!existing) return { error: "User tidak ditemukan." };
  const { error } = await db
    .from("profiles")
    .update({ metadata: { ...(existing.metadata ?? {}), ...patch } })
    .eq("id", userId);
  return error ? { error: error.message } : {};
}
