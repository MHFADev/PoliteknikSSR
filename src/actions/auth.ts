"use server"

import { createClient } from "@/lib/supabase/server"
import { headers } from "next/headers"

export async function signInWithGoogle(role?: string, next?: string) {
  const supabase = createClient()
  const host = (await headers()).get("host") || "localhost:3000"
  const protocol = process.env.NODE_ENV === "development" ? "http" : "https"
  const origin = process.env.NEXT_PUBLIC_SITE_URL || `${protocol}://${host}`
  // Role dari client TIDAK dipercaya untuk eskalasi: hanya role registrasi
  // publik yang diteruskan, sisanya dibuang (callback juga me-whitelist).
  const safeRole = role === "siswa" || role === "pembimbing" ? role : null
  const { safeInternalPath } = await import("@/lib/attendance-rules")
  const safeNext = next ? safeInternalPath(next, "/") : null
  const params = new URLSearchParams()
  if (safeRole) params.set("role", safeRole)
  if (safeNext && safeNext !== "/") params.set("next", safeNext)
  const qs = params.toString()
  const redirectTo = `${origin}/api/auth/callback${qs ? `?${qs}` : ""}`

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