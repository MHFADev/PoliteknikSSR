import { NextRequest, NextResponse } from "next/server";
import { uploadFile } from "@/lib/storage/upload-helper";
import { requireCaller, ACCESS_DENIED } from "@/lib/auth/guard";

/*
 * Upload hanya untuk dua pemanggil sah di UI:
 * - bucket "avatars": foto profil (semua role, ProfileForm)
 * - bucket "leave-proofs": bukti izin/sakit (siswa, LeaveRequestForm)
 * Keduanya gambar hasil kompresi client. Bucket lain ditolak agar
 * endpoint ini tidak jadi upload file arbitrary.
 */
const ALLOWED_BUCKETS = ["avatars", "leave-proofs", "logbook_photos"] as const;
const ALLOWED_EXTS = [".jpg", ".jpeg", ".png", ".gif", ".webp"];
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/jpg"];
const MAX_FILE_BYTES = 4 * 1024 * 1024; // payload Vercel maks ~4,5MB; gambar hasil kompresi client jauh di bawah ini

export async function POST(req: NextRequest) {
  try {
    const caller = await requireCaller();
    if (!caller) {
      return NextResponse.json({ error: ACCESS_DENIED }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const bucket = formData.get("bucket") as string | null;
    // userId selalu dari sesi login, tidak pernah dari client
    const userId = caller.id;

    if (!file || typeof file !== "object" || typeof file.arrayBuffer !== "function" || !bucket) {
      return NextResponse.json({ error: "Parameter file dan bucket wajib diisi" }, { status: 400 });
    }
    if (!(ALLOWED_BUCKETS as readonly string[]).includes(bucket)) {
      return NextResponse.json({ error: "Bucket upload tidak diizinkan" }, { status: 403 });
    }
    if ((bucket === "leave-proofs" || bucket === "logbook_photos") && caller.role !== "siswa") {
      return NextResponse.json({ error: ACCESS_DENIED }, { status: 403 });
    }
    if (!file.name || file.name.length > 200 || file.size <= 0) {
      return NextResponse.json({ error: "File tidak valid" }, { status: 400 });
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: "Ukuran file maksimal 4MB" }, { status: 400 });
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    const sniff = bytes.subarray(0, 12);
    const isJpeg = sniff[0] === 0xff && sniff[1] === 0xd8;
    const isPng = sniff.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
    const isGif = sniff.subarray(0, 4).toString() === "GIF8";
    const isWebp = sniff.subarray(0, 4).toString() === "RIFF" && sniff.subarray(8, 12).toString() === "WEBP";
    const ext = isJpeg ? ".jpg" : isPng ? ".png" : isGif ? ".gif" : isWebp ? ".webp" : "";
    if (!ext) {
      return NextResponse.json(
        { error: "Tipe file tidak diizinkan. Gunakan gambar (JPG, PNG, GIF, WEBP)." },
        { status: 400 }
      );
    }
    // Nama file aman: tanpa path, hanya karakter aman + ekstensi tervalidasi.
    const baseName = file.name
      .split(/[\\/]/)
      .pop()!
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-zA-Z0-9._-]/g, "-")
      .replace(/^\.+/, "")
      .slice(0, 100) || "upload";
    const safeName = `${baseName}${ext}`;

    const result = await uploadFile(bytes, safeName, bucket, userId);

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ url: result.url, path: result.path });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Gagal upload" }, { status: 500 });
  }
}
