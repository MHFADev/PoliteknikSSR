"use server"

import { createClient, createAdminClient } from "@/lib/supabase/server"
import { requireCaller, ACCESS_DENIED } from "@/lib/auth/guard"

function generateInitialAvatar(name: string): string {
  const initial = (name || "?").charAt(0).toUpperCase()
  const colors = ["#6366F1", "#3B82F6", "#8B5CF6", "#EC4899", "#F59E0B", "#10B981"]
  const bg = colors[name.length % colors.length]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" rx="60" fill="${bg}"/><text x="60" y="68" text-anchor="middle" fill="#fff" font-size="48" font-weight="700" font-family="sans-serif">${initial}</text></svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`
}

export async function sendReport(type: string, message: string) {
  try {
    const caller = await requireCaller()
    if (!caller) return { error: ACCESS_DENIED }
    const user = caller

    if (typeof type !== "string" || !type.trim() || type.length > 50) {
      return { error: "Jenis laporan tidak valid." }
    }
    if (typeof message !== "string" || !message.trim() || message.length > 2000) {
      return { error: "Isi laporan wajib diisi (maksimal 2000 karakter)." }
    }
    // Cegah mention massal dari isi laporan pengguna.
    const safeMessage = message.replace(/@(everyone|here)/gi, "@\u200b$1")

    const { data: profile } = await createAdminClient()
      .from("profiles")
      .select("full_name, role, avatar_url")
      .eq("id", caller.id)
      .single()

    const webhookUrl = process.env.DISCORD_REPORT_WEBHOOK
    if (!webhookUrl) return { error: "Webhook tidak dikonfigurasi." }

    const devRoleId = process.env.DISCORD_DEV_ROLE_ID
    const mention = devRoleId ? `<@&${devRoleId}>` : "@here"

    const avatarUrl = profile?.avatar_url || generateInitialAvatar(profile?.full_name || "")

    const embed = {
      title: `🚨 Laporan Baru Masuk!`,
      color: 0x6366F1,
      author: { name: profile?.full_name || "Tidak dikenal", icon_url: avatarUrl },
      thumbnail: { url: avatarUrl },
      fields: [
        { name: "Informasi Pelapor", value: `\`\`\`👤 Nama: ${profile?.full_name || "Tidak dikenal"}\n🎓 Role: ${profile?.role || "-"}\n📧 Email: ${user.email || "-"}\`\`\``, inline: false },
        { name: "📝 Pesan / Deskripsi", value: safeMessage },
      ],
      timestamp: new Date().toISOString(),
      footer: { text: "Sistem Laporan PKL" },
    }

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: `${mention} Laporan Baru Masuk!`,
        embeds: [embed],
      }),
    })

    if (!res.ok) {
      return { error: "Gagal mengirim laporan. Coba lagi nanti." }
    }

    return { success: true }
  } catch (err: any) {
    return { error: err.message || "Gagal mengirim laporan." }
  }
}