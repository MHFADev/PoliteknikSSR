import { NextResponse } from "next/server";
import { getSessionUser, refreshClaimsCookie } from "@/lib/auth/session";
import { createDbClient } from "@/lib/db/table";
import { getDbMode } from "@/lib/db/mode";

/*
 * GET /api/me — status sesi untuk client (pengganti auth.getUser +
 * query profiles dari browser). Juga menyegarkan claims cookie
 * middleware dari DB (mis. sesudah admin approve).
 */
export async function GET() {
  const mode = getDbMode();
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ mode, user: null });
  const db = createDbClient();
  const { data: profile } = await db
    .from("profiles")
    .select("id, full_name, role, approved, profile_completed, jurusan_id, kelas, avatar_url, metadata, users(email)")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile) return NextResponse.json({ mode, user: null });
  await refreshClaimsCookie(user.id);
  const { metadata, users, ...rest } = profile;
  return NextResponse.json({
    mode,
    user: { ...rest, email: users?.email ?? user.email, blocked: metadata?.blocked === true },
  });
}
