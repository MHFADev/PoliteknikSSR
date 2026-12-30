import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  CLAIMS_COOKIE,
  SESSION_COOKIE,
  destroySession,
  getSessionUser,
  setClaimsCookieFromProfile,
} from "@/lib/auth/session";
import { createDbClient } from "@/lib/db/table";
import { getDbMode } from "@/lib/db/mode";

/*
 * GET /api/me — status sesi untuk client (pengganti auth.getUser +
 * query profiles dari browser). Juga menyegarkan claims cookie
 * middleware dari DB (mis. sesudah admin approve).
 */
// Data sesi personal: jangan pernah masuk cache bersama.
const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export async function GET() {
  const mode = getDbMode();
  const user = await getSessionUser();
  if (!user) {
    // Cookie basi sesudah paksa logout/kedaluwarsa harus dibersihkan,
    // kalau tidak middleware terus mengira user masih login (loop blank).
    const store = await cookies();
    if (store.get(SESSION_COOKIE)?.value || store.get(CLAIMS_COOKIE)?.value) {
      await destroySession();
    }
    return NextResponse.json({ mode, user: null }, { headers: NO_STORE });
  }
  const db = createDbClient();
  const { data: profile } = await db
    .from("profiles")
    .select("id, full_name, role, approved, profile_completed, jurusan_id, kelas, avatar_url, metadata, users(email)")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile) {
    await destroySession();
    return NextResponse.json({ mode, user: null }, { headers: NO_STORE });
  }
  await setClaimsCookieFromProfile(user.id, profile);
  const { metadata, users, ...rest } = profile;
  return NextResponse.json(
    {
      mode,
      user: { ...rest, email: users?.email ?? user.email, blocked: metadata?.blocked === true },
    },
    { headers: NO_STORE },
  );
}
