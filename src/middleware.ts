import { NextResponse, type NextRequest } from "next/server";
import {
  canOpenDashboard,
  dashboardPathForRole,
  isRole,
  type Role,
} from "@/lib/auth/guard-rules";

/*
 * Middleware otorisasi rute (edge, tanpa akses DB).
 * Sesi = cookie httpOnly opaque (pkl_session, divalidasi server) +
 * claims bertanda tangan HMAC (pkl_claims) untuk routing saja.
 * Layout & guard server selalu membaca ulang profiles dari Neon.
 */

const SESSION_COOKIE = "pkl_session";
const CLAIMS_COOKIE = "pkl_claims";

interface Claims {
  sub: string;
  role: string;
  approved: boolean;
  pc: boolean;
  exp: number;
}

async function verifyClaims(value: string | undefined): Promise<Claims | null> {
  if (!value) return null;
  const [payload, sig] = value.split(".");
  if (!payload || !sig) return null;
  const secret = process.env.SESSION_SECRET || process.env.QR_SIGNING_SECRET ||
    (process.env.NODE_ENV === "production" ? "" : "dev-only-session-secret-ganti-di-produksi");
  if (!secret) return null;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const sigBytes = Uint8Array.from(
      atob(sig.replace(/-/g, "+").replace(/_/g, "/")),
      (c) => c.charCodeAt(0)
    );
    const valid = await crypto.subtle.verify(
      "HMAC", key, sigBytes, new TextEncoder().encode(payload)
    );
    if (!valid) return null;
    const claims = JSON.parse(
      atob(payload.replace(/-/g, "+").replace(/_/g, "/"))
    ) as Claims;
    if (!claims.sub || claims.exp < Math.floor(Date.now() / 1000)) return null;
    return claims;
  } catch {
    return null;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isAuthRoute = pathname === "/login";
  const isProtectedRoute = pathname.startsWith("/dashboard") || pathname === "/absen";
  const isProfileRoute = pathname === "/complete-profile";
  const isWaitingRoute = pathname === "/waiting-approval";
  if (pathname.startsWith("/_next") || pathname.includes(".")) {
    return NextResponse.next();
  }

  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  const claims = hasSession
    ? await verifyClaims(request.cookies.get(CLAIMS_COOKIE)?.value)
    : null;

  const redirectTo = (path: string) =>
    NextResponse.redirect(new URL(path, request.url));

  if (!hasSession || !claims) {
    if (isProtectedRoute || isProfileRoute || isWaitingRoute) {
      const url = new URL("/login", request.url);
      url.searchParams.set("redirectedFrom", pathname + request.nextUrl.search);
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  const role: Role = isRole(claims.role) ? claims.role : "siswa";
  const approved = claims.approved === true;

  if (!claims.pc && !["admin","owner","root"].includes(role) && !isProfileRoute && (isProtectedRoute || isWaitingRoute)) {
    return redirectTo("/complete-profile");
  }
  if (isProfileRoute) return NextResponse.next();

  if (isAuthRoute) {
    return redirectTo(approved ? dashboardPathForRole(role) : "/waiting-approval");
  }
  if (isWaitingRoute) {
    return approved ? redirectTo(dashboardPathForRole(role)) : NextResponse.next();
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
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/absen", "/login", "/complete-profile", "/waiting-approval"],
};
