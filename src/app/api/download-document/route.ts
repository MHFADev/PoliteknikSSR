import { NextResponse } from "next/server";
import { createDbClient } from "@/lib/db/table";
import { requireCaller, ACCESS_DENIED, ADMIN_ROLES } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

const MIME_MAP: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".png": "image/png", ".gif": "image/gif",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
};

/**
 * Proxy unduh dokumen siswa. Bukan proxy URL bebas:
 * - wajib login + approved,
 * - host harus storage aplikasi ini (/api/files lokal, host
 *   S3_PUBLIC_BASE_URL/S3_ENDPOINT) atau repo GitHub lama untuk
 *   dokumen sebelum migrasi,
 * - URL harus persis file_url dokumen terdaftar milik caller
 *   (sebagai siswa penerima atau pengirim), atau caller admin tier.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const url = searchParams.get("url");
  const rawFilename = searchParams.get("filename") || "dokumen";
  const mode = searchParams.get("mode") || "download";
  // Cegah header injection lewat filename.
  const filename = rawFilename.replace(/["\r\n\\]/g, "").slice(0, 200) || "dokumen";

  if (!url) {
    return NextResponse.json({ error: "Parameter url wajib diisi" }, { status: 400 });
  }
  if (mode !== "download" && mode !== "preview") {
    return NextResponse.json({ error: "Mode tidak valid" }, { status: 400 });
  }

  const caller = await requireCaller();
  if (!caller) {
    return NextResponse.json({ error: ACCESS_DENIED }, { status: 401 });
  }

  const isLocalFile = url.startsWith("/api/files/");
  if (!isLocalFile) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return NextResponse.json({ error: "Parameter url tidak valid" }, { status: 400 });
    }
    if (parsedUrl.protocol !== "https:" || parsedUrl.username || parsedUrl.password) {
      return NextResponse.json({ error: "Host tidak diizinkan" }, { status: 403 });
    }
    const allowedHosts = new Set<string>();
    for (const envUrl of [process.env.S3_PUBLIC_BASE_URL, process.env.S3_ENDPOINT]) {
      if (envUrl) { try { allowedHosts.add(new URL(envUrl).hostname); } catch {} }
    }
    let hostAllowed = allowedHosts.has(parsedUrl.hostname);
    if (!hostAllowed && parsedUrl.hostname === "raw.githubusercontent.com") {
      // Dokumen lama sebelum migrasi storage.
      const owner = process.env.GITHUB_OWNER;
      const repo = process.env.GITHUB_REPO;
      hostAllowed = !owner || !repo
        ? true
        : parsedUrl.pathname.startsWith(`/${owner}/${repo}/`);
    }
    if (!hostAllowed) {
      return NextResponse.json({ error: "Host tidak diizinkan" }, { status: 403 });
    }
  }

  // URL harus dokumen terdaftar yang boleh diakses caller.
  const admin = createDbClient();
  let docQuery = admin
    .from("student_documents")
    .select("id, student_id, admin_id")
    .eq("file_url", url);
  if (!ADMIN_ROLES.includes(caller.role)) {
    docQuery = docQuery.or(`student_id.eq.${caller.id},admin_id.eq.${caller.id}`);
  }
  const { data: doc } = await docQuery.limit(1).maybeSingle();
  if (!doc) {
    return NextResponse.json({ error: ACCESS_DENIED }, { status: 403 });
  }

  try {
    let body: any;
    let upstreamLength: string | null = null;
    if (isLocalFile) {
      const { getStorage } = await import("@/lib/storage");
      const pathOnly = url.split("?")[0].replace("/api/files/", "");
      const [bucket, ...rest] = pathOnly.split("/");
      const { data } = await getStorage().download(bucket, rest.join("/"));
      if (!data) return NextResponse.json({ error: "Gagal mengambil file" }, { status: 502 });
      body = new Uint8Array(data);
      upstreamLength = String(data.length);
    } else {
      const res = await fetch(url);
      if (!res.ok) {
        return NextResponse.json({ error: "Gagal mengambil file" }, { status: 502 });
      }
      body = res.body;
      upstreamLength = res.headers.get("content-length");
    }

    const ext = "." + filename.split(".").pop()?.toLowerCase();
    const contentType = MIME_MAP[ext] || "application/octet-stream";

    const headers: Record<string, string> = {
      "Content-Type": contentType,
      "X-Content-Type-Options": "nosniff",
    };
    if (upstreamLength) headers["Content-Length"] = upstreamLength;

    if (mode === "preview") {
      headers["Content-Disposition"] = `inline`;
      headers["Cache-Control"] = "private, max-age=3600";
    } else {
      headers["Content-Disposition"] = `attachment; filename="${filename}"`;
      headers["Cache-Control"] = "no-cache";
    }

    return new NextResponse(body, { status: 200, headers });
  } catch {
    return NextResponse.json({ error: "Gagal mengunduh file" }, { status: 500 });
  }
}
