import { createAdminClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { requireCaller, ADMIN_ROLES } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

function isCronRequest(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!cronSecret || !authHeader) return false;
  const expected = Buffer.from(`Bearer ${cronSecret}`);
  const actual = Buffer.from(authHeader);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function GET(request: Request) {
  try {
    // Hanya cron (CRON_SECRET) atau admin/owner/root approved yang
    // boleh memicu cleanup dokumen kedaluwarsa.
    let allowed = isCronRequest(request);
    if (!allowed) {
      allowed = !!(await requireCaller(ADMIN_ROLES));
    }
    if (!allowed) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const supabase = createAdminClient();
    const now = new Date().toISOString();

    const { data: expired, error: fetchError } = await supabase
      .from("student_documents")
      .select("id, file_url")
      .eq("is_kept", false)
      .lt("expires_at", now)
      // Satu run cron membersihkan maks 500; sisanya run berikutnya,
      // agar respons/ query .in() tidak membengkak tanpa batas.
      .limit(500);

    if (fetchError) {
      return NextResponse.json({ error: fetchError.message }, { status: 500 });
    }

    if (!expired || expired.length === 0) {
      return NextResponse.json({ deleted: 0 });
    }

    const ids = expired.map((d) => d.id);

    const { error: delError } = await supabase
      .from("student_documents")
      .delete()
      .in("id", ids);

    if (delError) {
      return NextResponse.json({ error: delError.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: ids.length });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
