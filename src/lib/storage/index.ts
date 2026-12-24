/*
 * storage/index.ts — Adapter storage foto/dokumen (server-only).
 * ================================================================
 * Pengganti Supabase Storage + GitHub storage lama.
 * Interface sama untuk semua backend (IStorageProvider):
 *   upload / getPublicUrl / getSignedUrl / delete / list / download
 *
 * Backend dipilih env STORAGE_PROVIDER:
 *   - "github": repo GitHub existing (default bila GITHUB_* terisi)
 *   - "s3"    : S3-compatible (R2/B2/MinIO/AWS) via SigV4 manual,
 *               env S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID,
 *               S3_SECRET_ACCESS_KEY, S3_REGION (default auto),
 *               S3_PUBLIC_BASE_URL (opsional, untuk URL publik).
 *               Signed URL = presigned GET SigV4.
 *   - "local" : filesystem lokal (default; demo/dev). File di
 *               STORAGE_LOCAL_DIR atau ./.data/uploads, disajikan
 *               lewat /api/files/<bucket>/<path> dengan tanda tangan
 *               HMAC (STORAGE_SIGNING_SECRET / QR_SIGNING_SECRET).
 *               Di serverless tanpa disk persisten, WAJIB pakai "s3".
 *
 * Bucket yang dipakai aplikasi: avatars, leave-proofs,
 * logbook_photos, student-documents.
 */

import fs from "fs/promises";
import path from "path";
import { createHmac, createHash } from "crypto";
import type { IStorageProvider, StorageFile } from "../repositories/interfaces/IStorageProvider";

export type { IStorageProvider, StorageFile };

function safeJoin(root: string, bucket: string, p: string): string {
  const clean = (s: string) => s.replace(/\\/g, "/").replace(/^\/+/, "");
  const full = path.resolve(root, clean(bucket), clean(p));
  if (!full.startsWith(path.resolve(root) + path.sep)) {
    throw new Error("Path storage tidak valid.");
  }
  return full;
}

function signingSecret(): string {
  return (
    process.env.STORAGE_SIGNING_SECRET ||
    process.env.QR_SIGNING_SECRET ||
    "dev-only-storage-secret-ganti-di-produksi"
  );
}

export function signLocalFile(bucket: string, p: string, expiresAt: number): string {
  return createHmac("sha256", signingSecret())
    .update(`${bucket}/${p}.${expiresAt}`)
    .digest("base64url");
}

export function verifyLocalFileSignature(
  bucket: string, p: string, exp: number, sig: string
): boolean {
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = signLocalFile(bucket, p, exp);
  return expected.length === sig.length &&
    createHmac("sha256", "cmp").update(expected).digest("hex") ===
      createHmac("sha256", "cmp").update(sig).digest("hex");
}

export class LocalStorageProvider implements IStorageProvider {
  private root = process.env.STORAGE_LOCAL_DIR ||
    path.join(process.cwd(), ".data", "uploads");

  async upload(bucket: string, p: string, file: File | Buffer, options?: { upsert?: boolean; contentType?: string }) {
    try {
      const full = safeJoin(this.root, bucket, p);
      if (!options?.upsert) {
        try { await fs.access(full); return { url: "", error: "File sudah ada." }; }
        catch { /* belum ada */ }
      }
      await fs.mkdir(path.dirname(full), { recursive: true });
      const buffer = Buffer.isBuffer(file) ? file : Buffer.from(await file.arrayBuffer());
      await fs.writeFile(full, buffer);
      const { url } = await this.getSignedUrl(bucket, p);
      return { url };
    } catch (err: any) {
      return { url: "", error: `Gagal upload file: ${err.message}` };
    }
  }

  getPublicUrl(bucket: string, p: string): string {
    // Lokal tidak punya URL publik abadi; kembalikan signed URL 7 hari.
    const exp = Math.floor(Date.now() / 1000) + 7 * 24 * 3600;
    return `/api/files/${bucket}/${p}?exp=${exp}&sig=${signLocalFile(bucket, p, exp)}`;
  }

  async getSignedUrl(bucket: string, p: string, expiresIn = 3600) {
    const exp = Math.floor(Date.now() / 1000) + expiresIn;
    return { url: `/api/files/${bucket}/${p}?exp=${exp}&sig=${signLocalFile(bucket, p, exp)}` };
  }

  async delete(bucket: string, paths: string[]) {
    for (const p of paths) {
      try { await fs.unlink(safeJoin(this.root, bucket, p)); } catch { /* abaikan */ }
    }
    return {};
  }

  async list(bucket: string, folder = ""): Promise<{ files: StorageFile[]; error?: string }> {
    try {
      const dir = safeJoin(this.root, bucket, folder || ".");
      const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
      const files: StorageFile[] = [];
      for (const e of entries) {
        if (!e.isFile()) continue;
        const stat = await fs.stat(path.join(dir, e.name));
        files.push({ name: e.name, size: stat.size, createdAt: stat.birthtime.toISOString() });
      }
      return { files };
    } catch (err: any) {
      return { files: [], error: err.message };
    }
  }

  async download(bucket: string, p: string) {
    try {
      return { data: await fs.readFile(safeJoin(this.root, bucket, p)) };
    } catch (err: any) {
      return { data: null, error: err.message };
    }
  }
}

// ---------------------------------------------------------------
// S3-compatible via SigV4 (tanpa SDK, fetch bawaan)
// ---------------------------------------------------------------

function sha256Hex(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}
function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

export class S3StorageProvider implements IStorageProvider {
  private endpoint = (process.env.S3_ENDPOINT || "").replace(/\/$/, "");
  private bucketName = process.env.S3_BUCKET || "";
  private accessKey = process.env.S3_ACCESS_KEY_ID || "";
  private secretKey = process.env.S3_SECRET_ACCESS_KEY || "";
  private region = process.env.S3_REGION || "auto";
  private publicBase = (process.env.S3_PUBLIC_BASE_URL || "").replace(/\/$/, "");

  private assertConfig() {
    if (!this.endpoint || !this.bucketName || !this.accessKey || !this.secretKey) {
      throw new Error(
        "Storage S3 belum dikonfigurasi: isi S3_ENDPOINT, S3_BUCKET, " +
        "S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY."
      );
    }
  }

  private objectUrl(bucket: string, p: string): string {
    const key = `${bucket}/${p}`.split("/").map(encodeURIComponent).join("/");
    return `${this.endpoint}/${this.bucketName}/${key}`;
  }

  private sign(method: string, url: URL, payloadHash: string, extraHeaders: Record<string, string> = {}) {
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const headers: Record<string, string> = {
      host: url.host,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      ...extraHeaders,
    };
    const signedHeaders = Object.keys(headers).sort().join(";");
    const canonicalHeaders = Object.keys(headers).sort()
      .map((k) => `${k}:${headers[k].trim()}\n`).join("");
    const canonical = [
      method, url.pathname, url.searchParams.toString(),
      canonicalHeaders, signedHeaders, payloadHash,
    ].join("\n");
    const scope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonical)].join("\n");
    const kSigning = hmac(
      hmac(hmac(hmac(`AWS4${this.secretKey}`, dateStamp), this.region), "s3"),
      "aws4_request"
    );
    const signature = createHmac("sha256", kSigning).update(toSign).digest("hex");
    return {
      ...headers,
      Authorization:
        `AWS4-HMAC-SHA256 Credential=${this.accessKey}/${scope}, ` +
        `SignedHeaders=${signedHeaders}, Signature=${signature}`,
    };
  }

  async upload(bucket: string, p: string, file: File | Buffer, options?: { upsert?: boolean; contentType?: string }) {
    try {
      this.assertConfig();
      const buffer = Buffer.isBuffer(file) ? file : Buffer.from(await file.arrayBuffer());
      const url = new URL(this.objectUrl(bucket, p));
      const headers = this.sign("PUT", url, sha256Hex(buffer), {
        "content-type": options?.contentType || "application/octet-stream",
      });
      const res = await fetch(url, { method: "PUT", headers, body: new Uint8Array(buffer) });
      if (!res.ok) return { url: "", error: `Upload S3 gagal (${res.status}).` };
      const { url: signed } = await this.getSignedUrl(bucket, p);
      return { url: this.publicBase ? this.getPublicUrl(bucket, p) : signed };
    } catch (err: any) {
      return { url: "", error: err.message };
    }
  }

  getPublicUrl(bucket: string, p: string): string {
    if (this.publicBase) return `${this.publicBase}/${bucket}/${p}`;
    return this.objectUrl(bucket, p);
  }

  async getSignedUrl(bucket: string, p: string, expiresIn = 3600) {
    try {
      this.assertConfig();
      const url = new URL(this.objectUrl(bucket, p));
      const now = new Date();
      const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
      const dateStamp = amzDate.slice(0, 8);
      const scope = `${dateStamp}/${this.region}/s3/aws4_request`;
      url.searchParams.set("X-Amz-Algorithm", "AWS4-HMAC-SHA256");
      url.searchParams.set("X-Amz-Credential", `${this.accessKey}/${scope}`);
      url.searchParams.set("X-Amz-Date", amzDate);
      url.searchParams.set("X-Amz-Expires", String(Math.min(expiresIn, 7 * 24 * 3600)));
      url.searchParams.set("X-Amz-SignedHeaders", "host");
      const canonical = [
        "GET", url.pathname,
        [...url.searchParams.entries()].sort().map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&"),
        `host:${url.host}\n`, "host", "UNSIGNED-PAYLOAD",
      ].join("\n");
      const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonical)].join("\n");
      const kSigning = hmac(
        hmac(hmac(hmac(`AWS4${this.secretKey}`, dateStamp), this.region), "s3"),
        "aws4_request"
      );
      url.searchParams.set(
        "X-Amz-Signature",
        createHmac("sha256", kSigning).update(toSign).digest("hex")
      );
      return { url: url.toString() };
    } catch (err: any) {
      return { url: "", error: err.message };
    }
  }

  async delete(bucket: string, paths: string[]) {
    try {
      this.assertConfig();
      for (const p of paths) {
        const url = new URL(this.objectUrl(bucket, p));
        await fetch(url, { method: "DELETE", headers: this.sign("DELETE", url, sha256Hex("")) });
      }
      return {};
    } catch (err: any) {
      return { error: err.message };
    }
  }

  async list(): Promise<{ files: StorageFile[]; error?: string }> {
    return { files: [], error: "list() S3 belum diimplementasikan; aplikasi tidak memakainya." };
  }

  async download(bucket: string, p: string) {
    try {
      this.assertConfig();
      const url = new URL(this.objectUrl(bucket, p));
      const res = await fetch(url, { headers: this.sign("GET", url, sha256Hex("")) });
      if (!res.ok) return { data: null, error: `Download S3 gagal (${res.status}).` };
      return { data: Buffer.from(await res.arrayBuffer()) };
    } catch (err: any) {
      return { data: null, error: err.message };
    }
  }
}

let cached: IStorageProvider | null = null;
export function getStorage(): IStorageProvider {
  if (!cached) {
    const provider = process.env.STORAGE_PROVIDER;
    if (provider === "s3") cached = new S3StorageProvider();
    else if (provider === "local") cached = new LocalStorageProvider();
    else if (provider === "github" || isGitHubStorageConfigured()) {
      // Default mempertahankan jalur existing bila env GitHub terisi.
      cached = new GitHubStorageProvider();
    } else cached = new LocalStorageProvider();
  }
  return cached;
}

// ---------------------------------------------------------------
// GitHub repo storage — jalur existing yang DIPERTAHANKAN.
// Repo dari env GITHUB_OWNER/GITHUB_REPO (nilai persis hanya di env
// deployment), branch main, path uploads/<bucket>/<path>, URL
// https://raw.githubusercontent.com/<owner>/<repo>/main/<path>.
// Metadata lama (avatar_url/proof_url/photo_url/file_url) tetap
// menunjuk file yang sama persis.
// ---------------------------------------------------------------

export class GitHubStorageProvider implements IStorageProvider {
  private get owner() { return process.env.GITHUB_OWNER || ""; }
  private get repo() { return process.env.GITHUB_REPO || ""; }
  private get rawBase() { return process.env.GITHUB_RAW_BASE || "https://raw.githubusercontent.com"; }

  async upload(bucket: string, p: string, file: File | Buffer, options?: { upsert?: boolean; contentType?: string }) {
    // p berbentuk <userId>/<timestamp>-<nama> dari upload-helper;
    // uploadToGitHub membentuk path uploads/<bucket>/<userId>/... sendiri,
    // jadi di sini p diteruskan sebagai nama file di folder user.
    const { uploadToGitHub } = await import("@/lib/github-storage");
    const [userId, ...rest] = p.split("/");
    const buffer = Buffer.isBuffer(file) ? file : Buffer.from(await file.arrayBuffer());
    const result = await uploadToGitHub(buffer, rest.join("/") || "upload.jpg", bucket, userId || "unknown");
    return { url: result.url, error: result.error };
  }

  getPublicUrl(bucket: string, p: string): string {
    return `${this.rawBase}/${this.owner}/${this.repo}/main/uploads/${bucket}/${p}`;
  }

  async getSignedUrl(bucket: string, p: string) {
    // Repo publik: URL raw memang publik seperti sebelumnya.
    return { url: this.getPublicUrl(bucket, p) };
  }

  async delete(bucket: string, paths: string[]) {
    const { deleteFromGitHub } = await import("@/lib/github-storage");
    for (const p of paths) {
      const { error } = await deleteFromGitHub(`uploads/${bucket}/${p}`);
      if (error) return { error };
    }
    return {};
  }

  async list(bucket: string, folder = ""): Promise<{ files: StorageFile[]; error?: string }> {
    const { listFiles } = await import("@/lib/github-storage");
    const names = await listFiles(folder ? `uploads/${bucket}/${folder}` : `uploads/${bucket}`);
    return { files: names.map((name) => ({ name, size: 0 })) };
  }

  async download(bucket: string, p: string) {
    const { downloadFromGitHub } = await import("@/lib/github-storage");
    const data = await downloadFromGitHub(`uploads/${bucket}/${p}`);
    return data ? { data } : { data: null, error: "File tidak ditemukan di repo GitHub." };
  }
}

export function isGitHubStorageConfigured(): boolean {
  return Boolean(process.env.GITHUB_TOKEN && process.env.GITHUB_OWNER && process.env.GITHUB_REPO);
}
