"use server";

import { verifyGoogleIdToken, relinkOrCreateGoogleUser } from "@/lib/auth/google";
import { createSession, destroySession } from "@/lib/auth/session";
import { dashboardPathForRole } from "@/lib/auth/guard-rules";

/*
 * Login Google via GIS: client mengirim ID token + nonce mentah;
 * server memverifikasi token (JWKS/aud/exp/nonce), relink/buat akun,
 * lalu membuat sesi cookie sendiri. Role dari client tidak dipercaya:
 * akun Google baru selalu siswa + belum approved + profile_completed
 * false, lalu complete-profile yang menentukan siswa/pembimbing.
 */
export async function signInWithGoogleCredential(
  credential: string,
  rawNonce?: string
): Promise<{ success?: true; redirectTo?: string; error?: string }> {
  try {
    if (!credential) return { error: "Token Google kosong." };
    const { createHash } = await import("crypto");
    const expectedNonce = rawNonce
      ? createHash("sha256").update(rawNonce).digest("hex")
      : undefined;
    const identity = await verifyGoogleIdToken(credential, { expectedNonce });
    const { profile } = await relinkOrCreateGoogleUser(identity);
    if (profile.metadata?.blocked === true) {
      return { error: "Akun Anda diblokir. Hubungi admin untuk informasi lebih lanjut." };
    }
    await createSession(profile.id);
    const redirectTo = !profile.profile_completed
      ? "/complete-profile"
      : profile.approved
        ? dashboardPathForRole(profile.role)
        : "/waiting-approval";
    return { success: true, redirectTo };
  } catch (err: any) {
    return { error: err?.message || "Login Google gagal." };
  }
}

export async function signOutAction(): Promise<{ success: true }> {
  await destroySession();
  return { success: true };
}
