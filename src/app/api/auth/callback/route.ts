import { createClient, createAdminClient } from "@/lib/supabase/server"
import { NextResponse } from "next/server"

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get("code")

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=Kode autentikasi tidak ditemukan`)
  }

  try {
    const supabase = createClient()
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    if (error || !data.session) {
      return NextResponse.redirect(`${origin}/login?error=Gagal autentikasi Google`)
    }

    const { user } = data
    if (!user) {
      return NextResponse.redirect(`${origin}/login?error=User tidak ditemukan`)
    }

    const admin = createAdminClient()
    const { data: profile } = await admin
      .from("profiles")
      .select("id")
      .eq("id", user.id)
      .maybeSingle()

    if (!profile) {
      const meta = user.user_metadata || {}
      // Role dari query/metadata hanya boleh siswa/pembimbing dan
      // approved selalu false: tidak ada eskalasi lewat OAuth.
      const requestedRole = searchParams.get("role") || meta.role || "siswa"
      const role = ["siswa", "pembimbing"].includes(requestedRole) ? requestedRole : "siswa"
      const rawAvatar = meta.avatar_url || meta.picture || null
      const avatarUrl =
        typeof rawAvatar === "string" && rawAvatar.startsWith("https://") && rawAvatar.length <= 500
          ? rawAvatar
          : null
      await admin.from("profiles").insert({
        id: user.id,
        full_name: "Pengguna Baru",
        role,
        approved: false,
        avatar_url: avatarUrl,
        created_at: user.created_at,
      })
      await admin.auth.admin.updateUserById(user.id, { user_metadata: { role, approved: false } })
    }

    const { safeInternalPath } = await import("@/lib/attendance-rules")
    const next = safeInternalPath(searchParams.get("next"), "/")
    return NextResponse.redirect(`${origin}${next}`)
  } catch (err) {
    console.error("[auth/callback] error:", err)
    return NextResponse.redirect(`${origin}/login?error=Terjadi kesalahan saat autentikasi`)
  }
}
