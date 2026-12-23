"use server";

import { Repositories } from "@/lib/repositories";
import { createAdminClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { createNotifications } from "./notifications";
import {
  requireCaller,
  canReviewStudent,
  ACCESS_DENIED,
  ADMIN_ROLES,
  STAFF_ROLES,
} from "@/lib/auth/guard";
import { fetchAllRows } from "@/lib/repositories/paginate";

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
  const caller = await requireCaller(ADMIN_ROLES);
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
  const caller = await requireCaller(ADMIN_ROLES);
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
  const adminSupabase = createAdminClient();
  const students = await fetchAllRows<any>((from, to) =>
    adminSupabase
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
  const caller = await requireCaller(ADMIN_ROLES);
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
  const caller = await requireCaller(ADMIN_ROLES);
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
  const caller = await requireCaller(ADMIN_ROLES);
  if (!caller) return { totalEvents: 0, upcomingEvents: 0, totalSiswa: 0 };
  return Repositories.calendar().getAdminStats();
}

export async function getStudents() {
  // Hanya dipakai halaman kalender admin (daftar semua siswa).
  const caller = await requireCaller(ADMIN_ROLES);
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
