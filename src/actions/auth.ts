"use server"

import { createClient } from "@/lib/supabase/server"
import { headers } from "next/headers"

export async function signInWithGoogle(role?: string) {
  const supabase = createClient()
  const host = (await headers()).get("host") || "localhost:3000"
  const protocol = process.env.NODE_ENV === "development" ? "http" : "https"
  const origin = process.env.NEXT_PUBLIC_SITE_URL || `${protocol}://${host}`
  // Role dari client TIDAK dipercaya untuk eskalasi: hanya role registrasi
  // publik yang diteruskan, sisanya dibuang (callback juga me-whitelist).
  const safeRole = role === "siswa" || role === "pembimbing" ? role : null
  const redirectTo = safeRole
    ? `${origin}/api/auth/callback?role=${encodeURIComponent(safeRole)}`
    : `${origin}/api/auth/callback`

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      queryParams: {
        access_type: "offline",
        prompt: "consent",
      },
    },
  })

  if (error) return { error: error.message }
  return { url: data.url }
}