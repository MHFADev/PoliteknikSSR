import { createClient, createAdminClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    // Hanya cron (CRON_SECRET) atau admin/owner/root yang boleh memicu cleanup
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = request.headers.get("authorization");
    let allowed = !!cronSecret && authHeader === `Bearer ${cronSecret}`;
    if (!allowed) {
      const sessionClient = createClient();
      const { data: { user } } = await sessionClient.auth.getUser();
      if (user) {
        const { data: profile } = await createAdminClient()
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .single();
        allowed = !!profile && ["admin", "owner", "root"].includes(profile.role);
      }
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
      .lt("expires_at", now);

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
