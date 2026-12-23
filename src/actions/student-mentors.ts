"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { requireCaller, ACCESS_DENIED, ADMIN_ROLES } from "@/lib/auth/guard";
import { fetchAllRows } from "@/lib/repositories/paginate";
import { getAppSettings } from "@/lib/repositories/supabase/app-settings";

export interface MentorInfo {
  id: string;
  fullName: string;
  jurusan: string | null;
  avatarUrl: string | null;
  studyProgramName: string | null;
}

export interface StudentMentorInfo {
  studentId: string;
  mentorId: string;
  assignedAt: string;
  mentorName: string;
  mentorNip: string | null;
  mentorInstansi: string | null;
  mentorJurusan: string | null;
  mentorAvatarUrl: string | null;
  studyProgramName: string | null;
  entryTime: string | null;
  lateTime: string | null;
}

/**
 * Get all available pembimbing.
 * Semua pembimbing ditampilkan ke semua siswa — siswa tetap bisa memilih
 * pembimbing dari jurusan lain. Filter jurusan dilakukan di frontend.
 */
export async function getAvailableMentors(_jurusanId?: string): Promise<MentorInfo[]> {
  const caller = await requireCaller();
  if (!caller) return [];

  const adminSupabase = createAdminClient();

  const { data } = await adminSupabase
    .from("profiles")
    .select("id, full_name, avatar_url, jurusan_id, study_programs!left(nama)")
    .eq("role", "pembimbing")
    .eq("approved", true)
    .order("full_name", { ascending: true });

  return (data || []).map((m: any) => ({
    id: m.id,
    fullName: m.full_name,
    jurusan: m.jurusan_id,
    avatarUrl: m.avatar_url,
    studyProgramName: m.study_programs?.nama || null,
  }));
}

/**
 * Get the current student's assigned mentor.
 */
export async function getMyMentor(): Promise<StudentMentorInfo | null> {
  const caller = await requireCaller(["siswa"]);
  if (!caller) return null;
  const supabase = createClient();
  const user = caller;

  const { data } = await supabase
    .from("student_mentors")
    .select("student_id, mentor_id, assigned_at, profiles!student_mentors_mentor_id_fkey!inner(full_name, identity_number, instansi, avatar_url, jurusan_id, study_programs!left(nama))")
    .eq("student_id", user.id)
    .single() as { data: any };

  if (!data) return null;

  // Jadwal presensi satu sumber kebenaran global (app_settings, diatur
  // admin/owner di Lokasi GPS) — bukan jadwal per pembimbing lagi.
  const appCfg = await getAppSettings();

  return {
    studentId: data.student_id,
    mentorId: data.mentor_id,
    assignedAt: data.assigned_at,
    mentorName: data.profiles?.full_name,
    mentorNip: data.profiles?.identity_number || null,
    mentorInstansi: data.profiles?.instansi || null,
    mentorJurusan: data.profiles?.jurusan_id,
    mentorAvatarUrl: data.profiles?.avatar_url,
    studyProgramName: data.profiles?.study_programs?.nama || null,
    entryTime: appCfg?.entry_time || "07:00",
    lateTime: appCfg?.late_time || "08:10",
  };
}

/**
 * Select (or change) a mentor for the current student.
 */
export async function selectMentor(mentorId: string): Promise<{ success: boolean; message?: string }> {
  try {
    // Siswa approved saja; relasi selalu untuk pemanggil sendiri.
    const caller = await requireCaller(["siswa"]);
    if (!caller) return { success: false, message: ACCESS_DENIED };
    const user = caller;

    // Mentor harus benar-benar pembimbing yang sudah disetujui.
    const adminSupabase = createAdminClient();
    const { data: mentor } = await adminSupabase
      .from("profiles")
      .select("id, role, approved")
      .eq("id", mentorId)
      .single();

    if (!mentor || mentor.role !== "pembimbing" || mentor.approved !== true) {
      return { success: false, message: "Pembimbing tidak ditemukan." };
    }

    // Delete existing mentor first, then insert (one student = one mentor)
    const { error: delError } = await adminSupabase
      .from("student_mentors")
      .delete()
      .eq("student_id", user.id);

    if (delError) {
      return { success: false, message: delError.message };
    }

    const { error } = await adminSupabase
      .from("student_mentors")
      .insert({ student_id: user.id, mentor_id: mentorId });

    if (error) {
      return { success: false, message: error.message };
    }

    revalidatePath("/dashboard/siswa");
    revalidatePath("/dashboard/pembimbing");
    return { success: true };
  } catch (e: any) {
    return { success: false, message: e.message || "Gagal memilih pembimbing." };
  }
}

/**
 * Get all students assigned to the current mentor (pembimbing view).
 */
export async function getMyStudents(): Promise<
  {
    id: string;
    fullName: string;
    kelas: string | null;
    identityNumber: string | null;
    avatarUrl: string | null;
    studyProgramName: string | null;
    instansi: string | null;
    assignedAt: string;
  }[]
> {
  // Pembimbing: siswa bimbingannya sendiri. Admin tier: semua siswa
  // yang punya pembimbing (query tanpa filter mentor).
  const caller = await requireCaller(["pembimbing", ...ADMIN_ROLES]);
  if (!caller) return [];
  const supabase = createAdminClient();

  const data = await fetchAllRows<any>((from, to) => {
    let query = supabase
      .from("student_mentors")
      .select("student_id, assigned_at, profiles!student_mentors_student_id_fkey!inner(id, full_name, kelas, identity_number, avatar_url, instansi, study_programs!left(nama))");
    if (caller.role === "pembimbing") query = query.eq("mentor_id", caller.id);
    return query
      .order("student_id", { ascending: true })
      .range(from, to);
  });

  return data.map((sm: any) => ({
    id: sm.profiles.id,
    fullName: sm.profiles.full_name,
    kelas: sm.profiles.kelas,
    identityNumber: sm.profiles.identity_number,
    avatarUrl: sm.profiles.avatar_url,
    studyProgramName: sm.profiles.study_programs?.nama || null,
    instansi: sm.profiles.instansi,
    assignedAt: sm.assigned_at,
  }));
}

/**
 * Remove a student from mentor (pembimbing can remove their student).
 */
export async function removeStudentFromMentor(studentId: string): Promise<{ success: boolean; message?: string }> {
  try {
    const caller = await requireCaller(["pembimbing", ...ADMIN_ROLES]);
    if (!caller) return { success: false, message: ACCESS_DENIED };

    const adminSupabase = createAdminClient();
    // Pembimbing hanya melepas siswa bimbingannya sendiri; admin tier semua.
    let query = adminSupabase
      .from("student_mentors")
      .delete()
      .eq("student_id", studentId);
    if (caller.role === "pembimbing") query = query.eq("mentor_id", caller.id);
    const { error } = await query;

    if (error) return { success: false, message: error.message };

    revalidatePath("/dashboard/siswa");
    revalidatePath("/dashboard/pembimbing");
    return { success: true };
  } catch (e: any) {
    return { success: false, message: e.message || "Gagal menghapus siswa." };
  }
}
