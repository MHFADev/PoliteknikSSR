import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const MIME_MAP: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".png": "image/png", ".gif": "image/gif",
  ".webp": "image/webp", ".svg": "image/svg+xml",
  ".bmp": "image/bmp",
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const url = searchParams.get("url");
  const filename = searchParams.get("filename") || "dokumen";
  const mode = searchParams.get("mode") || "download";

  if (!url) {
    return NextResponse.json({ error: "Missing url parameter" }, { status: 400 });
  }

  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return NextResponse.json({ error: "Invalid url parameter" }, { status: 400 });
  }
  const host = parsedUrl.hostname;
  const hostAllowed =
    host === "raw.githubusercontent.com" ||
    host === "github.com" ||
    host.endsWith(".supabase.co");
  if (parsedUrl.protocol !== "https:" || !hostAllowed) {
    return NextResponse.json({ error: "Host tidak diizinkan" }, { status: 403 });
  }

  try {
    const res = await fetch(url);
    if (!res.ok) {
      return NextResponse.json({ error: "Failed to fetch file" }, { status: 502 });
    }

    const blob = await res.blob();
    const ext = "." + filename.split(".").pop()?.toLowerCase();
    const contentType = MIME_MAP[ext] || res.headers.get("content-type") || "application/octet-stream";

    const headers: Record<string, string> = {
      "Content-Type": contentType,
      "Content-Length": blob.size.toString(),
      
      "X-Content-Type-Options": "nosniff",
    };

    if (mode === "preview") {
      headers["Content-Disposition"] = `inline`;
      headers["Cache-Control"] = "public, max-age=3600";
    } else {
      headers["Content-Disposition"] = `attachment; filename="${filename}"`;
      headers["Cache-Control"] = "no-cache";
    }

    return new NextResponse(blob, { status: 200, headers });
  } catch {
    return NextResponse.json({ error: "Failed to download file" }, { status: 500 });
  }
}
