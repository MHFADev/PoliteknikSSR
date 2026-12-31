"use server";

import { createDbClient } from "@/lib/db/table";
import { requireAdmin, ADMIN_DENIED } from "@/lib/auth/admin-guard";
import { fetchAllRows } from "@/lib/repositories/paginate";

/* Data export admin (dulu query langsung dari browser via RLS).
   Sekarang server action ter-guard admin/owner/root. */

function validRange(from: string, to: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to;
}

export async function getExportAttendance(dateFrom: string, dateTo: string) {
  if (!(await requireAdmin("export.data"))) return { error: ADMIN_DENIED, rows: [] as any[] };
  if (!validRange(dateFrom, dateTo)) return { error: "Rentang tanggal tidak valid.", rows: [] };
  const db = createDbClient();
  const run = (sel: string) => fetchAllRows<any>((from, to) =>
    db.from("attendance_records").select(sel)
      .gte("scanned_at", `${dateFrom}T00:00:00+07:00`)
      .lte("scanned_at", `${dateTo}T23:59:59+07:00`)
      .order("scanned_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to)
  );
  let data: any[];
  try { data = await run("scanned_at, status, profiles!attendance_records_student_id_fkey(full_name, identity_number, kelas, school_name, study_programs!left(nama, school_name))"); }
  catch { data = await run("scanned_at, status, profiles!attendance_records_student_id_fkey(full_name, identity_number, kelas, study_programs!left(nama))"); }
  return { rows: data.map((r: any) => ({ ...r, student: r.profiles })) };
}

export async function getExportLeave(dateFrom: string, dateTo: string) {
  if (!(await requireAdmin("export.data"))) return { error: ADMIN_DENIED, rows: [] as any[] };
  if (!validRange(dateFrom, dateTo)) return { error: "Rentang tanggal tidak valid.", rows: [] };
  const db = createDbClient();
  const data = await fetchAllRows<any>((from, to) =>
    db.from("leave_requests")
      .select("created_at, type, status, start_date, end_date, reason, profiles!leave_requests_student_id_fkey(full_name, identity_number, kelas)")
      .gte("created_at", `${dateFrom}T00:00:00+07:00`)
      .lte("created_at", `${dateTo}T23:59:59+07:00`)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to)
  );
  return { rows: data.map((r: any) => ({ ...r, student: r.profiles })) };
}

export async function getExportLogbook(dateFrom: string, dateTo: string) {
  if (!(await requireAdmin("export.data"))) return { error: ADMIN_DENIED, rows: [] as any[] };
  if (!validRange(dateFrom, dateTo)) return { error: "Rentang tanggal tidak valid.", rows: [] };
  const db = createDbClient();
  const data = await fetchAllRows<any>((from, to) =>
    db.from("logbook_entries")
      .select("entry_date, content, grade, feedback, profiles!logbook_entries_student_id_fkey(full_name, identity_number, kelas)")
      .gte("entry_date", dateFrom)
      .lte("entry_date", dateTo)
      .order("entry_date", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to)
  );
  return { rows: data.map((r: any) => ({ ...r, student: r.profiles })) };
}
