// PgStorageProvider — delegasi ke adapter storage (lokal/S3).
// Nama dipertahankan untuk kompatibilitas registry lama.
import { getStorage } from "@/lib/storage";
import type { IStorageProvider } from "../interfaces/IStorageProvider";

export class PgStorageProvider implements IStorageProvider {
  upload(bucket: string, p: string, file: File | Buffer, options?: { upsert?: boolean; contentType?: string }) {
    return getStorage().upload(bucket, p, file, options);
  }
  getPublicUrl(bucket: string, p: string) { return getStorage().getPublicUrl(bucket, p); }
  getSignedUrl(bucket: string, p: string, expiresIn?: number) { return getStorage().getSignedUrl(bucket, p, expiresIn); }
  delete(bucket: string, paths: string[]) { return getStorage().delete(bucket, paths); }
  list(bucket: string, folder?: string) { return getStorage().list(bucket, folder); }
  download(bucket: string, p: string) { return getStorage().download(bucket, p); }
}
