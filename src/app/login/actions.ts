"use server";

import { Repositories } from "@/lib/repositories";
import { headers } from "next/headers";
import { createPasswordResetToken } from "@/lib/auth/session";
import { getDbMode } from "@/lib/db/mode";

export async function signInWithPassword(email: string, password: string) {
  const result = await Repositories.users().signIn(email, password);
  if (result.error) {
    if (result.error === "AKUN_BELUM_DISETUJUI") {
      // Sesi sudah dibuat: arahkan ke ruang tunggu, bukan error mati.
      return { success: true, redirectTo: "/waiting-approval" };
    }
    if (result.error === "AKUN_DIBLOKIR") {
      return { error: "Akun Anda diblokir. Hubungi admin untuk informasi lebih lanjut." };
    }
    return { error: result.error };
  }
  return { success: true };
}

/*
 * Reset password: token sekali pakai (hash di DB, 1 jam).
 * Pengiriman email lewat webhook MAIL_WEBHOOK_URL (POST JSON
 * {to, subject, text, resetUrl}) bila dikonfigurasi — Neon tidak
 * menyediakan email. Tanpa webhook, respons tetap generik (tidak
 * membocorkan email terdaftar); di mode demo link dikembalikan
 * langsung untuk pengujian.
 */
export async function requestPasswordReset(email: string): Promise<{ success?: boolean; message?: string; error?: string }> {
  if (!email?.trim()) return { error: "Masukkan email terlebih dahulu." };
  const generic = {
    success: true,
    message: "Bila email terdaftar, link reset password telah dikirim ke email Anda.",
  };
  const { token } = await createPasswordResetToken(email);
  if (!token) return generic;

  const origin = (await headers()).get("origin") || "";
  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL ||
    origin ||
    `https://${(await headers()).get("host") || "localhost:3000"}`;
  const resetUrl = `${siteUrl}/reset-password?token=${encodeURIComponent(token)}`;

  if (getDbMode() === "demo") {
    return { ...generic, message: `Mode demo — link reset: ${resetUrl}` };
  }
  const webhook = process.env.MAIL_WEBHOOK_URL;
  if (webhook) {
    try {
      await fetch(webhook, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          to: email.trim().toLowerCase(),
          subject: "Reset password Politeknik SSR",
          text: `Klik link berikut untuk mengatur ulang password (berlaku 1 jam): ${resetUrl}`,
          resetUrl,
        }),
      });
    } catch {
      // Tetap generik: kegagalan kirim tidak membocorkan status akun.
      console.error("[reset] MAIL_WEBHOOK_URL gagal dipanggil");
    }
  } else {
    console.warn("[reset] MAIL_WEBHOOK_URL belum diisi; link reset tidak terkirim.");
  }
  return generic;
}
