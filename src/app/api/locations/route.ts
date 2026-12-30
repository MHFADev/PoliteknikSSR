/*
 * route.ts — API Route: Ambil Daftar Lokasi
 * ==========================================
 * API endpoint GET /api/locations untuk mengambil daftar lokasi
 * yang diizinkan untuk presensi (geofence).
 *
 * Geofence tidak terbuka publik: wajib login + approved (semua role).
 * Dipakai halaman absensi siswa untuk cek radius GPS.
 */

import { NextResponse } from "next/server";
import { requireCaller, ACCESS_DENIED } from "@/lib/auth/guard";
import { Repositories } from "@/lib/repositories";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const caller = await requireCaller();
    if (!caller) {
      return NextResponse.json({ error: ACCESS_DENIED }, { status: 401 });
    }

    // Daftar lokasi dari cache bersama repository (diinvalidasi saat
    // admin mengubah lokasi); bentuk respons dipertahankan persis.
    const locations = await Repositories.location().getAll();

    return NextResponse.json(
      locations.map((loc) => ({
        id: loc.id,
        nama: loc.nama,
        latitude: loc.latitude,
        longitude: loc.longitude,
        radius_meters: loc.radiusMeters,
      })),
      {
        headers: {
          // Hanya cache privat browser pemanggil yang sudah lolos
          // guard; verifikasi geofence tetap di server.
          "Cache-Control": "private, max-age=60",
        },
      }
    );
  } catch (error) {
    console.error("Error fetching locations:", error);
    return NextResponse.json(
      { error: "Gagal mengambil lokasi" },
      { status: 500 }
    );
  }
}
