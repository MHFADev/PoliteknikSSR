/*
 * upload-helper.ts — Upload file aplikasi lewat adapter storage.
 * Kompresi gambar agresif dipertahankan dari jalur lama (sharp,
 * max 1200px, JPEG q60); tujuan sekarang lokal/S3, bukan GitHub.
 */
import sharp from "sharp";
import { getStorage, GitHubStorageProvider } from "./index";
import { uploadToGitHub } from "@/lib/github-storage";

const MAX_SIZE_BYTES = 20 * 1024 * 1024;
const IMAGE_EXTS = [".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".tiff", ".avif"];

async function compressBuffer(buf: Buffer): Promise<Buffer> {
  try {
    const meta = await sharp(buf).metadata();
    const maxDim = 1200;
    const resizeOpts: any = { withoutEnlargement: true };
    if ((meta.width && meta.width > maxDim) || (meta.height && meta.height > maxDim)) {
      resizeOpts.width = maxDim;
      resizeOpts.height = maxDim;
      resizeOpts.fit = "inside";
    }
    return await sharp(buf).resize(resizeOpts).jpeg({ quality: 60, mozjpeg: true }).toBuffer();
  } catch {
    return buf;
  }
}

export async function uploadFile(
  fileBuffer: Buffer,
  fileName: string,
  bucket: string,
  userId: string
): Promise<{ url: string; path: string; error?: string }> {
  if (fileBuffer.length > MAX_SIZE_BYTES) {
    return { url: "", path: "", error: `Ukuran file maksimal 20MB. File ini ${(fileBuffer.length / 1024 / 1024).toFixed(1)}MB.` };
  }
  if (getStorage() instanceof GitHubStorageProvider) {
    // Jalur existing persis: kompresi + path + URL raw GitHub lama.
    const result = await uploadToGitHub(fileBuffer, fileName, bucket, userId);
    if (result.error) return { url: "", path: "", error: result.error };
    const marker = "/main/";
    const idx = result.url.indexOf(marker);
    return { url: result.url, path: idx >= 0 ? result.url.slice(idx + marker.length) : result.url };
  }
  const ext = "." + fileName.split(".").pop()?.toLowerCase();
  const isImage = IMAGE_EXTS.includes(ext);
  const compressed = isImage ? await compressBuffer(fileBuffer) : fileBuffer;
  const finalName = isImage ? fileName.replace(/\.[^.]+$/, ".jpg") : fileName;
  const safeName = finalName.replace(/\s+/g, "-").replace(/[^a-zA-Z0-9._-]/g, "") || "upload";
  const path = `${userId}/${Date.now()}-${safeName}`;
  const result = await getStorage().upload(bucket, path, compressed, {
    upsert: true,
    contentType: isImage ? "image/jpeg" : "application/octet-stream",
  });
  if (result.error) return { url: "", path: "", error: result.error };
  // URL tersimpan harus berumur panjang: signed 7 hari untuk lokal,
  // publik/presigned untuk S3 (getPublicUrl).
  const url = getStorage().getPublicUrl(bucket, path);
  return { url, path: `${bucket}/${path}` };
}
