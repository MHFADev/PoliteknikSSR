"use server"

import { createAdminClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import {
  requireCaller,
  canReviewStudent,
  isMentorOf,
  ACCESS_DENIED,
  ADMIN_ROLES,
  STAFF_ROLES,
} from "@/lib/auth/guard"

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

export async function getMentorSettings(mentorId?: string) {
  const caller = await requireCaller()
  if (!caller) return null

  const id = mentorId || caller.id
  // Scope: pengaturan mentor hanya untuk mentor itu sendiri, siswa
  // bimbingannya, atau admin/owner/root.
  const allowed =
    id === caller.id ||
    ADMIN_ROLES.includes(caller.role) ||
    (caller.role === "siswa" && (await isMentorOf(id, caller.id)))
  if (!allowed) return null
  const adminSupabase = createAdminClient()
  const { data } = await adminSupabase
    .from("mentor_settings")
    .select("entry_time, late_time, work_days")
    .eq("mentor_id", id)
    .maybeSingle()

  return {
    entryTime: data?.entry_time || "07:00",
    lateTime: data?.late_time || "08:10",
    workDays: Array.isArray(data?.work_days) ? data.work_days : [1, 2, 3, 4, 5],
  }
}

export async function saveMentorSettings(
  entryTime: string,
  lateTime: string,
  workDays: number[],
) {
  // Hanya pembimbing approved, dan selalu untuk dirinya sendiri
  // (mentor_id tidak pernah dari input client).
  const caller = await requireCaller(["pembimbing"])
  if (!caller) return { error: ACCESS_DENIED }
  const user = caller
  if (!TIME_RE.test(entryTime ?? "") || !TIME_RE.test(lateTime ?? "")) {
    return { error: "Format jam tidak valid." }
  }
  if (
    !Array.isArray(workDays) ||
    workDays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
  ) {
    return { error: "Hari kerja tidak valid." }
  }

  const adminSupabase = createAdminClient()
  const { error } = await adminSupabase
    .from("mentor_settings")
    .upsert({
      mentor_id: user.id,
      entry_time: entryTime,
      late_time: lateTime,
      work_days: workDays,
      updated_at: new Date().toISOString(),
    })

  if (error) return { error: error.message }
  revalidatePath("/dashboard/pembimbing/settings")
  return { success: true }
}

export async function getStudentEffectiveSettings(studentId: string) {
  const caller = await requireCaller()
  if (!caller) return null
  // Siswa hanya dirinya; pembimbing hanya bimbingannya; admin tier semua.
  const allowed =
    caller.id === studentId ||
    (STAFF_ROLES.includes(caller.role) && (await canReviewStudent(caller, studentId)))
  if (!allowed) return null

  const adminSupabase = createAdminClient()

  const { data: mentor } = await adminSupabase
    .from("student_mentors")
    .select("mentor_id")
    .eq("student_id", studentId)
    .maybeSingle()

  if (mentor) {
    const { data: ms } = await adminSupabase
      .from("mentor_settings")
      .select("entry_time, late_time, work_days")
      .eq("mentor_id", mentor.mentor_id)
      .maybeSingle()

    if (ms) {
      return {
        entryTime: ms.entry_time || "07:00",
        lateTime: ms.late_time || "08:10",
        workDays: Array.isArray(ms.work_days) ? ms.work_days : [1, 2, 3, 4, 5],
        mentorId: mentor.mentor_id,
      }
    }
  }

  const { data: appCfg } = await adminSupabase
    .from("app_settings")
    .select("entry_time, late_time")
    .eq("id", 1)
    .maybeSingle()

  return {
    entryTime: appCfg?.entry_time || "07:00",
    lateTime: appCfg?.late_time || "08:10",
    workDays: [1, 2, 3, 4, 5],
    mentorId: mentor?.mentor_id || null,
  }
}

export async function getCurrentPembimbingSettings() {
  const caller = await requireCaller(["pembimbing"])
  if (!caller) return null

  const adminSupabase = createAdminClient()
  const { data } = await adminSupabase
    .from("mentor_settings")
    .select("entry_time, late_time, work_days")
    .eq("mentor_id", caller.id)
    .maybeSingle()

  return {
    entryTime: data?.entry_time || "07:00",
    lateTime: data?.late_time || "08:10",
    workDays: Array.isArray(data?.work_days) ? data.work_days : [1, 2, 3, 4, 5],
  }
}