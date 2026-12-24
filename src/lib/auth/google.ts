/*
 * google.ts — Verifikasi Google ID token (GIS) di server + relink akun.
 * ================================================================
 * Tombol GIS di client mengirim credential (ID token JWT) ke server
 * action; di sini token diverifikasi penuh sebelum dipercaya:
 *   - signature RS256 terhadap JWKS Google (cache sesuai Cache-Control),
 *   - iss accounts.google.com, aud = NEXT_PUBLIC_GOOGLE_CLIENT_ID,
 *   - exp/iat, email_verified = true, nonce bila client mengirimnya.
 * Tidak ada redirect OAuth Supabase lagi (domain sendiri tetap).
 *
 * Relink: oauth_accounts(provider='google', provider_subject=sub)
 * cocok → akun itu. Belum ada tapi email sama dengan users yang ada
 * → tautkan oauth_accounts ke user tersebut (akun tidak digandakan;
 * bila user bersama itu belum punya profiles PKL, profil dibuat).
 * Belum ada keduanya → users+profiles+oauth baru siswa,
 * approved=false, profile_completed=false (gerbang complete-profile).
 * Role/approved TIDAK PERNAH diambil dari token/client.
 */

import { createPublicKey, createVerify } from "crypto";
import { getDbMode, SETUP_MESSAGE } from "@/lib/db/mode";
import {
  getAccountByOAuth, getAccountByEmail, getUserRowByEmail,
  createAccount, attachProfile, linkOAuth, recordLoginAttempt,
} from "./accounts";

export interface GoogleIdentity {
  sub: string;
  email: string;
  name: string;
  picture?: string;
}

interface Jwk { kid: string; kty: string; n: string; e: string; alg?: string }

let jwksCache: { keys: Jwk[]; expiresAt: number } | null = null;

async function fetchJwks(): Promise<Jwk[]> {
  if (jwksCache && jwksCache.expiresAt > Date.now()) return jwksCache.keys;
  const res = await fetch("https://www.googleapis.com/oauth2/v3/certs", {
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Gagal mengambil kunci publik Google.");
  const body = (await res.json()) as { keys: Jwk[] };
  const maxAge = Number(
    (res.headers.get("cache-control") || "").match(/max-age=(\d+)/)?.[1] ?? 3600
  );
  jwksCache = { keys: body.keys, expiresAt: Date.now() + maxAge * 1000 };
  return body.keys;
}

function b64urlToBuffer(s: string): Buffer {
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

/**
 * Verifikasi ID token. `jwksOverride` hanya untuk unit test.
 * Mengembalikan identitas atau melempar Error dengan pesan aman.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  opts?: { expectedNonce?: string; jwksOverride?: Jwk[]; clientId?: string }
): Promise<GoogleIdentity> {
  const clientId = opts?.clientId ?? process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  if (!clientId) throw new Error("Login Google belum dikonfigurasi (NEXT_PUBLIC_GOOGLE_CLIENT_ID kosong).");
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Token Google tidak valid.");
  const [headerB64, payloadB64, signatureB64] = parts;
  let header: any, payload: any;
  try {
    header = JSON.parse(b64urlToBuffer(headerB64).toString("utf8"));
    payload = JSON.parse(b64urlToBuffer(payloadB64).toString("utf8"));
  } catch {
    throw new Error("Token Google tidak valid.");
  }
  if (header.alg !== "RS256" || !header.kid) throw new Error("Token Google tidak valid.");

  const keys = opts?.jwksOverride ?? (await fetchJwks());
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("Kunci penandatangan Google tidak dikenal.");

  const publicKey = createPublicKey({ key: jwk as any, format: "jwk" });
  const verifier = createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  const valid = verifier.verify(publicKey, b64urlToBuffer(signatureB64));
  if (!valid) throw new Error("Tanda tangan token Google tidak valid.");

  const nowS = Math.floor(Date.now() / 1000);
  if (!["accounts.google.com", "https://accounts.google.com"].includes(payload.iss)) {
    throw new Error("Issuer token Google tidak valid.");
  }
  if (payload.aud !== clientId) throw new Error("Token Google bukan untuk aplikasi ini.");
  if (typeof payload.exp !== "number" || payload.exp < nowS) {
    throw new Error("Token Google sudah kedaluwarsa, coba lagi.");
  }
  if (typeof payload.iat === "number" && payload.iat > nowS + 300) {
    throw new Error("Token Google tidak valid.");
  }
  if (opts?.expectedNonce && payload.nonce !== opts.expectedNonce) {
    throw new Error("Nonce login Google tidak cocok, coba lagi.");
  }
  if (!payload.sub || !payload.email || payload.email_verified !== true) {
    throw new Error("Email Google belum terverifikasi.");
  }
  return {
    sub: String(payload.sub),
    email: String(payload.email).toLowerCase(),
    name: String(payload.name || payload.email.split("@")[0]),
    picture: payload.picture ? String(payload.picture) : undefined,
  };
}

/**
 * Cari/buat akun untuk identitas Google terverifikasi.
 * Mengembalikan akun gabungan (profiles + email users) + apakah
 * profil PKL baru (perlu complete-profile). Semua penulisan
 * users/profiles/oauth_accounts transaksional via accounts.ts.
 */
export async function relinkOrCreateGoogleUser(
  identity: GoogleIdentity
): Promise<{ profile: any; isNew: boolean }> {
  if (getDbMode() === "setup") throw new Error(SETUP_MESSAGE);
  const oauth = {
    provider: "google",
    provider_subject: identity.sub,
    email: identity.email,
  };
  const now = new Date().toISOString();
  const strip = (account: any) => {
    const { password_hash: _hash, ...profile } = account;
    return profile;
  };

  const bySub = await getAccountByOAuth("google", identity.sub);
  if (bySub) {
    await recordLoginAttempt({
      email: identity.email, userId: bySub.id, success: true,
    }).catch(() => {});
    return { profile: strip(bySub), isNew: false };
  }

  const byEmail = await getAccountByEmail(identity.email);
  if (byEmail) {
    // Relink: akun password lama tetap satu, oauth ditempel ke users.
    const linked = await linkOAuth(byEmail.id, oauth, {
      emailVerifiedAt: now,
      avatarUrlIfEmpty: identity.picture ?? null,
    });
    await recordLoginAttempt({
      email: identity.email, userId: byEmail.id, success: true,
    }).catch(() => {});
    return { profile: strip(linked), isNew: false };
  }

  const existingUser = await getUserRowByEmail(identity.email);
  if (existingUser) {
    // User bersama app lain, belum punya profil PKL: buat profilnya
    // (siswa, belum approved, belum complete) + tautkan oauth.
    const attached = await attachProfile(existingUser.id, {
      full_name: identity.name,
      role: "siswa",
      approved: false,
      profile_completed: false,
      avatar_url: identity.picture ?? null,
      metadata: {},
    }, oauth, { emailVerifiedAt: now });
    await recordLoginAttempt({
      email: identity.email, userId: existingUser.id, success: true,
    }).catch(() => {});
    return { profile: strip(attached), isNew: true };
  }

  const created = await createAccount({
    email: identity.email,
    passwordHash: null, // Google-only; must_reset_password=true
    emailVerifiedAt: now,
    profile: {
      full_name: identity.name,
      role: "siswa",
      approved: false,
      profile_completed: false,
      avatar_url: identity.picture ?? null,
      metadata: {},
    },
    oauth,
  });
  await recordLoginAttempt({
    email: identity.email, userId: created.id, success: true,
  }).catch(() => {});
  return { profile: strip(created), isNew: true };
}
