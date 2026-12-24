import { NextResponse } from "next/server";
// Endpoint migrasi sekali pakai sudah dihapus sesudah cutover Neon.
export async function POST() { return NextResponse.json({ error: "Not found" }, { status: 404 }); }
