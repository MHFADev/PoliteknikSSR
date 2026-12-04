import { NextRequest, NextResponse } from "next/server";
import { uploadToGitHub } from "@/lib/github-storage";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  try {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const bucket = formData.get("bucket") as string | null;
    // userId selalu dari sesi login, tidak pernah dari client
    const userId = user.id;

    if (!file || !bucket) {
      return NextResponse.json({ error: "Parameter file dan bucket wajib diisi" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const result = await uploadToGitHub(Buffer.from(arrayBuffer), file.name, bucket, userId);

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ url: result.url });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Gagal upload" }, { status: 500 });
  }
}
