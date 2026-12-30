import { NextResponse, type NextRequest } from "next/server";
import { destroySession } from "@/lib/auth/session";

/*
 * GET /api/auth/session-ended — jalan keluar saat cookie sesi/claims
 * masih ada di browser, tetapi sesi server sudah dicabut (paksa logout,
 * idle kedaluwarsa, akun dinonaktifkan).
 *
 * Tanpa rute ini terjadi loop: layout server redirect ke /login,
 * middleware melihat claims lama yang masih valid lalu redirect balik
 * ke dashboard, layout menolak lagi — halaman blank.
 *
 * Rute ini menghapus kedua cookie lebih dulu, baru redirect ke login.
 */
export async function GET(request: NextRequest) {
  await destroySession();
  const response = NextResponse.redirect(
    new URL("/login?reason=session-ended", request.url),
  );
  response.headers.set("Cache-Control", "no-store");
  return response;
}
