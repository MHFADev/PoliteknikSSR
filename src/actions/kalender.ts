"use server";

import { Repositories } from "@/lib/repositories";
import { createDbClient } from "@/lib/db/table";
import { revalidatePath } from "next/cache";
import { createNotifications } from "./notifications";
import {
  requireCaller,
  requirePermission,
  canReviewStudent,
  ACCESS_DENIED,
  ADMIN_ROLES,
  STAFF_ROLES,
} from "@/lib/auth/guard";
import { fetchAllRows } from "@/lib/repositories/paginate";
import {
  summarizeStaffMonth,
  todayWib,
  wibDateString,
  type StaffDayCounts,
} from "@/lib/attendance-status";
import { getResolvedAttendanceSettings } from "@/lib/repositories/postgresql/PgAttendanceRepository";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidYearMonth(year: unknown, month: unknown): boolean {
  return (
    typeof year === "number" && Number.isInteger(year) && year >= 2000 && year <= 2100 &&
    typeof month === "number" && Number.isInteger(month) && month >= 1 && month <= 12
  );
}

function isValidDateString(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

type EventInput = {
  title: string;
  description: string | null;
  event_date: string;
  end_date: string | null;
  tipe: "libur" | "event";
  student_id: string | null;
};

function validateEvent(input: EventInput): { clean: EventInput } | { error: string } {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (!title || title.length > 200) {
    return { error: "Judul event wajib diisi (maksimal 200 karakter)." };
  }
  const description =
    input.description == null ? null : typeof input.description === "string" ? input.description.trim() || null : undefined;
  if (description === undefined || (description && description.length > 2000)) {
    return { error: "Deskripsi event tidak valid (maksimal 2000 karakter)." };
  }
  if (!isValidDateString(input.event_date)) {
    return { error: "Tanggal event tidak valid." };
  }
  if (input.end_date != null && !isValidDateString(input.end_date)) {
    return { error: "Tanggal selesai event tidak valid." };
  }
  if (input.end_date && input.end_date < input.event_date) {
    return { error: "Tanggal selesai tidak boleh sebelum tanggal mulai." };
  }
  if (input.tipe !== "libur" && input.tipe !== "event") {
    return { error: "Tipe event tidak valid." };
  }
  if (input.student_id != null && (typeof input.student_id !== "string" || !UUID_RE.test(input.student_id))) {
    return { error: "ID siswa tujuan tidak valid." };
  }
  return {
    clean: {
      title,
      description,
      event_date: input.event_date,
      end_date: input.end_date ?? null,
      tipe: input.tipe,
      student_id: input.student_id ?? null,
    },
  };
}

export async function getEvents(year: number, month: number, studentId?: string | null) {
  const caller = await requireCaller();
  if (!caller) return [];
  if (!isValidYearMonth(year, month)) return [];
  // Siswa hanya boleh melihat event umum + event untuk dirinya.
  const isStaff = STAFF_ROLES.includes(caller.role);
  if (isStaff && studentId != null && !UUID_RE.test(studentId)) return [];
  const effectiveStudentId = isStaff ? studentId ?? null : caller.id;
  return Repositories.calendar().getEvents(year, month, effectiveStudentId);
}

export async function getAllEvents(search?: string) {
  // Hanya dipakai halaman kalender admin.
  const caller = await requirePermission("calendar.manage");
  if (!caller) return [];
  const cleanSearch = typeof search === "string" ? search.slice(0, 100) : undefined;
  return Repositories.calendar().getAllEvents(cleanSearch);
}

export async function addEvent(
  title: string,
  description: string | null,
  event_date: string,
  end_date: string | null,
  tipe: "libur" | "event",
  student_id: string | null
) {
  const caller = await requirePermission("calendar.manage");
  if (!caller) return { success: false, message: ACCESS_DENIED };

  const valid = validateEvent({ title, description, event_date, end_date, tipe, student_id });
  if ("error" in valid) return { success: false, message: valid.error };
  const clean = valid.clean;

  const result = await Repositories.calendar().createEvent({
    title: clean.title,
    description: clean.description,
    eventDate: clean.event_date,
    endDate: clean.end_date,
    tipe: clean.tipe,
    studentId: clean.student_id,
    createdBy: caller.id,
  });

  if (result.error) return { success: false, message: result.error };

  // Notifikasi semua siswa tentang event baru (berpaginasi)
  const db = createDbClient();
  const students = await fetchAllRows<any>((from, to) =>
    db
      .from("profiles")
      .select("id")
      .eq("role", "siswa")
      .order("id", { ascending: true })
      .range(from, to)
  );
  if (students.length) {
    await createNotifications(
      students.map((s: any) => ({
        user_id: s.id,
        title: clean.tipe === "libur" ? "Hari libur baru" : "Event baru",
        message: clean.title,
        link: "/dashboard/siswa/kalender",
      }))
    );
  }

  revalidatePath("/dashboard/admin/kalender");
  revalidatePath("/dashboard/siswa/kalender");
  return { success: true };
}

export async function updateEvent(
  id: string,
  title: string,
  description: string | null,
  event_date: string,
  end_date: string | null,
  tipe: "libur" | "event",
  student_id: string | null
) {
  const caller = await requirePermission("calendar.manage");
  if (!caller) return { success: false, message: ACCESS_DENIED };
  if (typeof id !== "string" || !UUID_RE.test(id)) {
    return { success: false, message: "ID event tidak valid." };
  }

  const valid = validateEvent({ title, description, event_date, end_date, tipe, student_id });
  if ("error" in valid) return { success: false, message: valid.error };
  const clean = valid.clean;

  const result = await Repositories.calendar().updateEvent(id, {
    title: clean.title,
    description: clean.description,
    eventDate: clean.event_date,
    endDate: clean.end_date,
    tipe: clean.tipe,
    studentId: clean.student_id,
  });

  if (result.error) return { success: false, message: result.error };

  revalidatePath("/dashboard/admin/kalender");
  revalidatePath("/dashboard/siswa/kalender");
  return { success: true };
}

export async function deleteEvent(id: string) {
  const caller = await requirePermission("calendar.manage");
  if (!caller) return { success: false, message: ACCESS_DENIED };
  if (typeof id !== "string" || !UUID_RE.test(id)) {
    return { success: false, message: "ID event tidak valid." };
  }

  const result = await Repositories.calendar().deleteEvent(id);

  if (result.error) return { success: false, message: result.error };

  revalidatePath("/dashboard/admin/kalender");
  revalidatePath("/dashboard/siswa/kalender");
  return { success: true };
}

export async function getStudentAttendanceByMonth(studentId: string, year: number, month: number) {
  const empty = { records: [], leaves: [], studentSince: null };
  const caller = await requireCaller();
  if (!caller) return empty;
  if (typeof studentId !== "string" || !UUID_RE.test(studentId)) return empty;
  if (!isValidYearMonth(year, month)) return empty;
  // Siswa hanya data dirinya; pembimbing hanya bimbingannya; admin semua.
  if (caller.role === "siswa") {
    if (studentId !== caller.id) return empty;
  } else if (!(await canReviewStudent(caller, studentId))) {
    return empty;
  }
  return Repositories.calendar().getStudentAttendanceByMonth(studentId, year, month);
}

export async function getAdminCalendarStats() {
  const caller = await requirePermission("calendar.manage");
  if (!caller) return { totalEvents: 0, upcomingEvents: 0, totalSiswa: 0 };
  return Repositories.calendar().getAdminStats();
}

export async function getStudents() {
  // Hanya dipakai halaman kalender admin (daftar semua siswa).
  const caller = await requirePermission("calendar.manage");
  if (!caller) return [];
  return Repositories.users().getAllStudents();
}

export async function getUpcomingEvents(limit = 5) {
  const caller = await requireCaller();
  if (!caller) return [];
  const cleanLimit =
    typeof limit === "number" && Number.isFinite(limit)
      ? Math.min(50, Math.max(1, Math.floor(limit)))
      : 5;
  return Repositories.calendar().getUpcomingEvents(cleanLimit);
}

/**
 * Ringkasan presensi per tanggal satu bulan untuk kalender staff.
 * Scope: admin/owner/root = semua siswa approved; pembimbing =
 * hanya siswa bimbingannya (student_mentors). Yang dikembalikan
 * hanya hitungan agregat per status — tidak ada data per siswa.
 */
export async function getCalendarAttendanceSummary(
  year: number,
  month: number
): Promise<{
  days: Record<string, StaffDayCounts>;
  totalStudents: number;
  workDays: number[];
}> {
  const empty = { days: {}, totalStudents: 0, workDays: [1, 2, 3, 4, 5] };
  const caller = await requirePermission("attendance.view");
  if (!caller || !STAFF_ROLES.includes(caller.role)) return empty;
  if (!isValidYearMonth(year, month)) return empty;

  const db = createDbClient();

  // 1. Siswa dalam scope pemanggil.
  let studentIds: string[] | null = null; // null = semua (admin)
  if (caller.role === "pembimbing") {
    const mentorRows = await fetchAllRows<any>((from, to) =>
      db
        .from("student_mentors")
        .select("student_id")
        .eq("mentor_id", caller.id)
        .order("student_id", { ascending: true })
        .range(from, to)
    );
    studentIds = mentorRows.map((r: any) => r.student_id);
    if (studentIds.length === 0) return empty;
  }

  const studentRows = await fetchAllRows<any>((from, to) => {
    let q = db
      .from("profiles")
      .select("id, created_at")
      .eq("role", "siswa")
      .eq("approved", true)
      .order("id", { ascending: true })
      .range(from, to);
    if (studentIds) q = q.in("id", studentIds);
    return q;
  });
  const students = studentRows.map((r: any) => ({
    id: r.id as string,
    joinDate: r.created_at ? wibDateString(r.created_at) : null,
  }));
  if (students.length === 0) return empty;
  const scopeIds = students.map((s) => s.id);

  // 2. Rentang bulan WIB + tanggal libur bulan itu.
  const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthEnd = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const nextMonth =
    month === 12
      ? `${year + 1}-01`
      : `${year}-${String(month + 1).padStart(2, "0")}`;

  const [records, leaves, liburEvents, resolved] = await Promise.all([
    fetchAllRows<any>((from, to) =>
      db
        .from("attendance_records")
        .select("student_id, scanned_at, status")
        .in("student_id", scopeIds)
        .gte("scanned_at", `${monthStart}T00:00:00+07:00`)
        .lt("scanned_at", `${nextMonth}-01T00:00:00+07:00`)
        .order("scanned_at", { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<any>((from, to) =>
      db
        .from("leave_requests")
        .select("student_id, start_date, end_date, type")
        .in("student_id", scopeIds)
        .eq("status", "disetujui")
        .lte("start_date", monthEnd)
        .gte("end_date", monthStart)
        .order("start_date", { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<any>((from, to) =>
      db
        .from("calendar_events")
        .select("event_date, end_date")
        .eq("tipe", "libur")
        .lte("event_date", monthEnd)
        .or(`end_date.gte.${monthStart},event_date.gte.${monthStart}`)
        .order("event_date", { ascending: true })
        .range(from, to)
    ),
    getResolvedAttendanceSettings(),
  ]);

  const liburDates = new Set<string>();
  for (const ev of liburEvents) {
    const from = ev.event_date < monthStart ? monthStart : ev.event_date;
    const to = ev.end_date && ev.end_date < monthEnd ? ev.end_date : monthEnd;
    for (
      let d = new Date(`${from}T00:00:00Z`);
      d <= new Date(`${to}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1)
    ) {
      liburDates.add(d.toISOString().slice(0, 10));
    }
  }

  const workDays = resolved.schedule.workDays;
  const days = summarizeStaffMonth({
    students,
    records: records.map((r: any) => ({
      studentId: r.student_id,
      dateStr: wibDateString(r.scanned_at),
      status: r.status,
    })),
    leaves: leaves.map((l: any) => ({
      studentId: l.student_id,
      startDate: l.start_date,
      endDate: l.end_date,
      type: l.type,
    })),
    liburDates,
    todayStr: todayWib(),
    workDays,
    year,
    month,
  });

  return { days, totalStudents: students.length, workDays };
}

export interface CalendarPresentPerson {
  studentId: string;
  fullName: string;
  avatarUrl: string | null;
  identityNumber: string | null;
  kelas: string | null;
  jurusan: string | null;
  schoolName: string | null;
  status: "hadir" | "telat";
  scannedAt: string;
}

/**
 * Daftar siswa yang HADIR (masuk/terlambat) per tanggal dalam satu bulan,
 * lengkap dengan foto + identitas untuk avatar stack dan panel detail.
 * Scope: admin/owner/root semua record presensi bulan itu (termasuk
 * presensi lama dan akun non-siswa yang ikut absen); pembimbing hanya
 * siswa bimbingannya (student_mentors).
 */
export async function getCalendarAttendancePeople(
  year: number,
  month: number
): Promise<Record<string, CalendarPresentPerson[]>> {
  const caller = await requirePermission("attendance.view");
  if (!caller || !STAFF_ROLES.includes(caller.role) || !isValidYearMonth(year, month)) return {};
  const db = createDbClient();

  let studentIds: string[] | null = null;
  if (caller.role === "pembimbing") {
    const mentorRows = await fetchAllRows<any>((from, to) =>
      db
        .from("student_mentors")
        .select("student_id")
        .eq("mentor_id", caller.id)
        .order("student_id", { ascending: true })
        .range(from, to)
    );
    studentIds = mentorRows.map((r: any) => r.student_id);
    if (studentIds.length === 0) return {};
  }

  // Ambil record presensi bulan ini DULU, tanpa menyaring role/approved.
  // Presensi lama (mis. owner/admin yang ikut absen sebelum fitur ini ada)
  // tetap harus tampil real-time dari database, bukan hanya siswa approved.
  const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const nextMonth =
    month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
  const records = await fetchAllRows<any>((from, to) => {
    let q = db
      .from("attendance_records")
      .select("student_id, scanned_at, status")
      .gte("scanned_at", `${monthStart}T00:00:00+07:00`)
      .lt("scanned_at", `${nextMonth}-01T00:00:00+07:00`)
      .order("scanned_at", { ascending: true })
      .range(from, to);
    if (studentIds) q = q.in("student_id", studentIds);
    return q;
  });
  if (records.length === 0) return {};

  const attendeeIds = [...new Set(records.map((r: any) => r.student_id).filter(Boolean))];
  const profileRows = await fetchAllRows<any>((from, to) =>
    db
      .from("profiles")
      .select("id, full_name, avatar_url, identity_number, kelas, jurusan_id, school_name")
      .in("id", attendeeIds)
      .order("full_name", { ascending: true })
      .range(from, to)
  );

  const jurusanIds = [...new Set(profileRows.map((r: any) => r.jurusan_id).filter(Boolean))];
  const jurusanRows = jurusanIds.length
    ? await fetchAllRows<any>((from, to) =>
        db
          .from("study_programs")
          .select("id, nama, school_name")
          .in("id", jurusanIds)
          .order("id", { ascending: true })
          .range(from, to)
      )
    : [];
  const jurusanById = new Map(jurusanRows.map((r: any) => [r.id, r]));

  const profileById = new Map(profileRows.map((r: any) => [r.id, r]));
  const byDate: Record<string, CalendarPresentPerson[]> = {};
  const seen = new Set<string>();
  for (const record of records) {
    const status = record.status === "telat" ? "telat" : record.status === "hadir" ? "hadir" : null;
    if (!status) continue;
    const dateStr = wibDateString(record.scanned_at);
    const key = `${dateStr}:${record.student_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const profile = profileById.get(record.student_id);
    if (!profile) continue;
    const jurusan = profile.jurusan_id ? jurusanById.get(profile.jurusan_id) : null;
    (byDate[dateStr] ??= []).push({
      studentId: profile.id,
      fullName: profile.full_name ?? "Tanpa nama",
      avatarUrl: profile.avatar_url ?? null,
      identityNumber: profile.identity_number ?? null,
      kelas: profile.kelas ?? null,
      jurusan: jurusan?.nama ?? null,
      schoolName: profile.school_name ?? jurusan?.school_name ?? null,
      status,
      scannedAt: record.scanned_at,
    });
  }
  for (const people of Object.values(byDate)) {
    people.sort((a, b) => a.scannedAt.localeCompare(b.scannedAt));
  }
  return byDate;
}
