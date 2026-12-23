import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import {
  canOpenDashboard,
  dashboardPathForRole,
  isRole,
  type Role,
} from "@/lib/auth/guard-rules";

/**
 * Middleware otorisasi rute.
 *
 * Role + approved SELALU dibaca dari public.profiles (RLS: profil
 * sendiri), TIDAK PERNAH dari user_metadata — metadata bisa diubah
 * user sendiri, jadi mempercayainya = siswa bisa membuka UI admin.
 * Bila profil tidak terbaca (query gagal / baris belum ada), perlakukan
 * paling sempit: role siswa, belum approved. Jangan percaya metadata
 * sebagai cadangan.
 */
export async function middleware(request: NextRequest) {
  let response: NextResponse;
  let user: any = null;
  let supabase: any = null;
  try {
    const result = await updateSession(request);
    response = result.response;
    user = result.user;
    supabase = result.supabase;
  } catch {
    response = NextResponse.next();
  }
  const { pathname } = request.nextUrl;

  const isAuthRoute = pathname === "/login";
  const isProtectedRoute = pathname.startsWith("/dashboard") || pathname === "/absen";
  const isProfileRoute = pathname === "/complete-profile";
  const isWaitingRoute = pathname === "/waiting-approval";
  const isApiRoute = pathname.startsWith("/_next") || pathname.includes(".");

  if (isApiRoute) return response;

  // Redirect yang tetap membawa cookie hasil refresh sesi dari
  // updateSession, supaya sesi tidak putus gara-gara redirect.
  function redirectTo(path: string) {
    const redirectResponse = NextResponse.redirect(new URL(path, request.url));
    for (const cookie of response.cookies.getAll()) {
      redirectResponse.cookies.set(cookie);
    }
    return redirectResponse;
  }

  if (!user) {
    if (isProtectedRoute || isProfileRoute || isWaitingRoute) {
      const redirectUrl = new URL("/login", request.url);
      redirectUrl.searchParams.set("redirectedFrom", pathname + request.nextUrl.search);
      const redirectResponse = NextResponse.redirect(redirectUrl);
      for (const cookie of response.cookies.getAll()) {
        redirectResponse.cookies.set(cookie);
      }
      return redirectResponse;
    }
    return response;
  }

  if (isProfileRoute) {
    // Melengkapi profil memang untuk user login yang belum approved
    // (mis. baru masuk via Google). Approved pun dibiarkan lewat;
    // action completeProfile sendiri yang menolak perubahan berulang.
    // Keputusan rute ini tidak butuh role/approved, jadi query profiles
    // dilewati (hemat 1 round-trip); gerbang login di atas tetap jalan.
    return response;
  }

  // Sudah login: role + approved dari profiles, bukan metadata.
  let role: Role = "siswa";
  let approved = false;
  try {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, approved")
      .eq("id", user.id)
      .single();
    if (profile && isRole(profile.role)) role = profile.role;
    approved = profile?.approved === true;
  } catch {
    // Query gagal: tetap paling sempit (siswa, belum approved).
  }

  if (isAuthRoute) {
    return redirectTo(approved ? dashboardPathForRole(role) : "/waiting-approval");
  }

  if (isWaitingRoute) {
    // Sudah approved tidak perlu menunggu; belum approved diam di sini
    // (jangan redirect ke dashboard, itu yang bikin loop).
    return approved ? redirectTo(dashboardPathForRole(role)) : response;
  }

  if (isProtectedRoute) {
    if (!approved) return redirectTo("/waiting-approval");
    if (pathname === "/absen" && role !== "siswa") {
      return redirectTo(dashboardPathForRole(role));
    }
    if (!canOpenDashboard(role, pathname)) {
      return redirectTo(dashboardPathForRole(role));
    }
  }

  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/absen", "/login", "/complete-profile", "/waiting-approval"],
};
