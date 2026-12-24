import { NextRequest, NextResponse } from "next/server";
import { getStorage, verifyLocalFileSignature } from "@/lib/storage";

/*
 * GET /api/files/<bucket>/<path>?exp=&sig= — sajikan file storage
 * lokal hanya dengan signed URL valid (HMAC, kedaluwarsa).
 * Backend S3 tidak lewat sini (presigned URL langsung ke S3).
 */
const MIME: Record<string, string> = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
  ".gif": "image/gif", ".webp": "image/webp", ".pdf": "application/pdf",
};

export async function GET(
  req: NextRequest,
  { params }: { params: { path: string[] } }
) {
  const [bucket, ...rest] = params.path;
  const filePath = rest.join("/");
  const exp = Number(req.nextUrl.searchParams.get("exp"));
  const sig = req.nextUrl.searchParams.get("sig") || "";
  if (!bucket || !filePath || !verifyLocalFileSignature(bucket, filePath, exp, sig)) {
    return NextResponse.json({ error: "Link file tidak valid atau kedaluwarsa." }, { status: 403 });
  }
  const { data, error } = await getStorage().download(bucket, filePath);
  if (!data) {
    return NextResponse.json({ error: error || "File tidak ditemukan." }, { status: 404 });
  }
  const ext = filePath.slice(filePath.lastIndexOf(".")).toLowerCase();
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "content-type": MIME[ext] || "application/octet-stream",
      "cache-control": "private, max-age=3600",
    },
  });
}
