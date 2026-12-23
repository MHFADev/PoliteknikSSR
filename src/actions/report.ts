"use server"

import { createAdminClient } from "@/lib/supabase/server"
import { requireCaller, ACCESS_DENIED } from "@/lib/auth/guard"
import {
  buildDiscordReportPayload,
  checkReportRateLimit,
  isReportType,
  reportErrorMessage,
  sendDiscordReport,
} from "@/lib/report"

export async function sendReport(type: string, message: string) {
  try {
    // Hanya login + approved (semua role, termasuk owner).
    const caller = await requireCaller()
    if (!caller) return { error: ACCESS_DENIED }

    if (!isReportType(type)) {
      return { error: "Kategori laporan tidak valid." }
    }
    if (typeof message !== "string" || !message.trim() || message.length > 2000) {
      return { error: "Isi laporan wajib diisi (maksimal 2000 karakter)." }
    }
    if (!checkReportRateLimit(caller.id)) {
      return { error: "Terlalu banyak laporan. Tunggu sebentar lalu coba lagi." }
    }

    const { data: profile } = await createAdminClient()
      .from("profiles")
      .select("avatar_url")
      .eq("id", caller.id)
      .single()

    const payload = buildDiscordReportPayload({
      type,
      message: message.trim(),
      fullName: caller.fullName,
      role: caller.role,
      email: caller.email,
      avatarUrl: profile?.avatar_url ?? null,
      devRoleId: process.env.DISCORD_DEV_ROLE_ID || null,
    })

    const result = await sendDiscordReport(process.env.DISCORD_REPORT_WEBHOOK, payload)
    if (!result.ok) {
      console.error(`[report] Laporan gagal terkirim: ${result.reason}${result.status ? ` HTTP ${result.status}` : ""}`)
      return { error: reportErrorMessage(result) }
    }
    return { success: true }
  } catch (err) {
    console.error("[report] Error tak terduga:", err instanceof Error ? err.name : "unknown")
    return { error: "Gagal mengirim laporan. Coba lagi nanti." }
  }
}
