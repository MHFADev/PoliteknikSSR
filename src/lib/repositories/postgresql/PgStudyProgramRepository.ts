// ============================================================
// PgStudyProgramRepository — Implementasi IStudyProgramRepository
// ============================================================
// Menangani data program studi / jurusan dan relasi
// antara siswa dengan pembimbing (student_mentors).
//
// Mapping Pg (snake_case) → Domain (camelCase):
// - student_id → studentId
// - mentor_id → mentorId
// ============================================================

import { unstable_cache, revalidateTag } from "next/cache";
import { createDbClient } from "@/lib/db/table";
import { STUDY_PROGRAMS_TAG } from "../cache-tags";
import { fetchAllRows } from "../paginate";
import type { StudyProgram, StudentMentor } from "../types";
import type { IStudyProgramRepository } from "../interfaces/IStudyProgramRepository";

/** Mapping baris Pg ke tipe domain StudyProgram */
function mapStudyProgram(row: any): StudyProgram {
  return {
    id: row.id,
    nama: row.nama,
    kode: row.kode,
    schoolName: row.school_name ?? null,
  };
}

/** Mapping baris Pg ke tipe domain StudentMentor */
function mapStudentMentor(row: any): StudentMentor {
  return {
    studentId: row.student_id,
    mentorId: row.mentor_id,
  };
}

/*
 * Daftar jurusan: data bersama non-sensitif, dibaca register,
 * broadcast, dan form tambah siswa. Di-cache lintas request,
 * diinvalidasi revalidateTag pada ensure() di bawah dan mutasi
 * admin (create/deleteStudyProgram). Revalidate 300 dtk pengaman.
 */
const fetchAllStudyPrograms = unstable_cache(
  async (): Promise<StudyProgram[]> => {
    let res = await createDbClient().from("study_programs").select("id, nama, kode, school_name").order("nama", { ascending: true });
    if (res.error) res = await createDbClient().from("study_programs").select("id, nama, kode").order("nama", { ascending: true });
    const { data, error } = res;
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapStudyProgram);
  },
  ["study-programs"],
  { tags: [STUDY_PROGRAMS_TAG], revalidate: 300 }
);

export class PgStudyProgramRepository implements IStudyProgramRepository {
  /**
   * getAll — Ambil semua program studi
   * @returns Array program studi
   */
  async getAll(): Promise<StudyProgram[]> {
    try {
      return await fetchAllStudyPrograms();
    } catch {
      return [];
    }
  }

  /**
   * ensure — Pastikan program studi ada (buat jika belum)
   *
   * Alur:
   * 1. Cek apakah program studi sudah ada (case-insensitive)
   * 2. Jika sudah ada, kembalikan ID-nya
   * 3. Jika belum, buat baru dengan kode otomatis dari nama
   *
   * @param nama — Nama program studi (contoh: "D4 Animation")
   * @returns ID program studi atau error
   */
  async ensure(nama: string): Promise<{ id?: string; error?: string }> {
    const db = createDbClient();
    const trimmed = nama.trim();
    if (!trimmed) return { error: "Nama program studi tidak boleh kosong." };

    // --- Cari program studi yang sudah ada (case-insensitive) ---
    const { data: existing } = await db
      .from("study_programs")
      .select("id")
      .ilike("nama", trimmed)
      .maybeSingle();

    if (existing) return { id: existing.id };

    // --- Generate kode otomatis dari nama (uppercase, tanpa karakter spesial) ---
    const kode = trimmed
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 10);

    // --- Buat program studi baru ---
    const { data, error } = await db
      .from("study_programs")
      .insert({ nama: trimmed, kode })
      .select("id")
      .single();

    if (error) return { error: error.message };
    revalidateTag(STUDY_PROGRAMS_TAG);
    return { id: data.id };
  }

  /**
   * getStudentMentors — Ambil semua relasi siswa-pembimbing
   * @returns Array relasi (studentId, mentorId)
   */
  async getStudentMentors(): Promise<StudentMentor[]> {
    const db = createDbClient();

    // Semua relasi memang dibutuhkan pemanggil; paginasi melewati
    // batas max-rows PostgREST (sebelumnya terpotong diam-diam).
    const data = await fetchAllRows<any>((from, to) =>
      db
        .from("student_mentors")
        .select("student_id, mentor_id")
        .order("student_id", { ascending: true })
        .range(from, to)
    );

    return data.map(mapStudentMentor);
  }

  /**
   * setStudentMentor — Tetapkan pembimbing untuk siswa
   * @param studentId — UUID siswa
   * @param mentorId — UUID pembimbing
   */
  async setStudentMentor(
    studentId: string,
    mentorId: string
  ): Promise<{ error?: string }> {
    const db = createDbClient();

    // --- Upsert: jika sudah ada relasi, akan diupdate ---
    const { error } = await db
      .from("student_mentors")
      .upsert(
        {
          student_id: studentId,
          mentor_id: mentorId,
        },
        { onConflict: "student_id" }
      );

    if (error) return { error: error.message };
    return {};
  }
}
