/*
 * route.ts — Endpoint migrasi SEKALI PAKAI Supabase -> Neon.
 *
 * !!! WAJIB DIHAPUS SEBELUM CUTOVER PRODUKSI !!!
 * Bersama src/lib/migration/ dan env MIGRATION_TOKEN. Endpoint ini
 * hanya hidup di deploy Preview branch neon-migrasi selama jendela
 * migrasi; jangan pernah ikut ke main/produksi.
 *
 * Proteksi:
 * - Env MIGRATION_TOKEN kosong -> 404 (endpoint seolah tidak ada).
 * - Header x-migration-token salah/kosong -> 404 yang sama
 *   (timing-safe, tanpa oracle beda status).
 * - POST saja; body JSON { "dryRun": true|false } (default dry-run:
 *   tanpa body eksplisit dryRun:false tidak ada tulis ke Neon).
 * - Respons hanya laporan hitung/checksum, tanpa secret/PII.
 * - Cache-Control no-store.
 */

import { NextResponse } from "next/server";
import { migrationTokenValid, redact, runMigration } from "@/lib/migration/neon-migrate";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Hobby: maks 300 detik. Migrasi data PKL kecil; bila timeout,
// jalankan ulang (idempotent) — tabel yang sudah masuk tidak dobel.
export const maxDuration = 300;

const NOT_FOUND = () =>
  NextResponse.json({ error: "Not found" }, {
    status: 404,
    headers: { "Cache-Control": "no-store" },
  });

export async function POST(request: Request) {
  if (!migrationTokenValid(
        request.headers.get("x-migration-token"),
        process.env.MIGRATION_TOKEN)) {
    return NOT_FOUND();
  }

  let dryRun = true;
  try {
    const body = await request.json().catch(() => ({}));
    dryRun = body?.dryRun !== false;
  } catch {
    dryRun = true;
  }

  try {
    const report = await runMigration({ dryRun });
    return NextResponse.json(report, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: any) {
    console.error("[migrate-neon] gagal:", redact(error?.message ?? error));
    return NextResponse.json(
      { error: "Migrasi gagal", detail: redact(error?.message ?? "unknown").slice(0, 500) },
      { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

// Metode lain: seolah tidak ada.
export async function GET() { return NOT_FOUND(); }
export async function PUT() { return NOT_FOUND(); }
export async function DELETE() { return NOT_FOUND(); }
export async function PATCH() { return NOT_FOUND(); }
