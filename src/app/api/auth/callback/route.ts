// Stub migrasi Neon: callback OAuth Supabase lama tidak dipakai lagi.
// Login Google sekarang GIS + signInWithIdToken jalur auth Neon.
// Route dipertahankan sebagai stub agar file lama di branch tertimpa
// (push-files tidak bisa menghapus file repo).
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  return NextResponse.redirect(new URL("/login", request.url));
}
