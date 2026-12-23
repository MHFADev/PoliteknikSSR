/*
 * route.ts — API Route: Ambil Daftar Lokasi
 * ==========================================
 * API endpoint GET /api/locations untuk mengambil daftar lokasi
 * yang diizinkan untuk presensi (geofence).
 *
 * Geofence tidak terbuka publik: wajib login + approved (semua role).
 * Dipakai komponen LocationVerifier (siswa).
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireCaller, ACCESS_DENIED } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const caller = await requireCaller();
    if (!caller) {
      return NextResponse.json({ error: ACCESS_DENIED }, { status: 401 });
    }

    const supabase = createAdminClient();
    const { data: locations } = await supabase
      .from("allowed_locations")
      .select("id, nama, latitude, longitude, radius_meters")
      .order("created_at", { ascending: true });

    return NextResponse.json(locations || []);
  } catch (error) {
    console.error("Error fetching locations:", error);
    return NextResponse.json(
      { error: "Gagal mengambil lokasi" },
      { status: 500 }
    );
  }
}
