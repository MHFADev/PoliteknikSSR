export const UPLOAD_CATEGORIES = {
  tugas: { label: "Upload Tugas", title: "Tugas" },
  kegiatan: { label: "Upload Kegiatan", title: "Kegiatan" },
  "jurnal-harian": { label: "Upload Jurnal Harian", title: "Jurnal Harian" },
} as const;

export type UploadCategory = keyof typeof UPLOAD_CATEGORIES;

export function isUploadCategory(v: string): v is UploadCategory {
  return v in UPLOAD_CATEGORIES;
}

/** Batas per file. Payload fungsi Vercel maks 4,5 MB, jadi 4 MB aman. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_UPLOAD_LABEL = "4 MB";

export const UPLOAD_ACCEPT =
  ".pdf,.jpg,.jpeg,.png,.webp,.gif,.mp4,.webm,.mov,application/pdf,image/*,video/mp4,video/webm,video/quicktime";

export function formatBytes(n: number): string {
  if (!n) return "0 KB";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}
