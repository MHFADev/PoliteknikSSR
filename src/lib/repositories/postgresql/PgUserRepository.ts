// ============================================================
// PgUserRepository — Implementasi IUserRepository
// ============================================================
// Mengelola operasi CRUD user, autentikasi, dan statistik
// presensi dengan Neon sebagai backend database.
//
// Semua query server-only lewat createDbClient (Neon/demo).
// Auth: bcrypt + sesi cookie (lib/auth/session), bukan provider eksternal.
// Email+password di users (kanonis bersama), metadata+role di profiles;
// penulisan akun transaksional via lib/auth/accounts.
// ============================================================

import type {
  User,
  UserRole,
  CreateUserInput,
  PendingUser,
  AttendanceStatsQuery,
  AttendanceStats,
} from "../types";
import type { IUserRepository } from "../interfaces/IUserRepository";
import { cache } from "react";
import { createDbClient } from "@/lib/db/table";
import { createSession, destroySession, destroyAllSessions, verifyCredentials, hashPassword, getSessionUser } from "@/lib/auth/session";
import { fetchAllRows } from "../paginate";
import { generatePermanentStudentToken } from "@/lib/qr-token";
import { isRegisterRole } from "@/lib/auth/guard-rules";
import { createAccount, deleteAccount } from "@/lib/auth/accounts";

export class PgUserRepository implements IUserRepository {
  /**
   * mapToUser — Mapping row database (snake_case) ke domain type User (camelCase)
   * @param profile - Row dari tabel profiles (bisa termasuk join study_programs)
   * @param email   - Email (opsional; default dari profile.email)
   * @returns User domain object
   */
  private mapToUser(profile: any, email?: string): User {
    return {
      id: profile.id,
      email: email || profile.users?.email || profile.email || "",
      fullName: profile.full_name || "",
      role: profile.role || "siswa",
      identityNumber: profile.identity_number || null,
      instansi: profile.instansi || null,
      schoolName: profile.school_name || null,
      kelas: profile.kelas || null,
      jurusanId: profile.jurusan_id || null,
      studyProgramName: profile.study_programs?.nama || null,
      avatarUrl: profile.avatar_url || null,
      approved: profile.approved ?? false,
      createdAt: profile.created_at || new Date().toISOString(),
    };
  }

  /**
   * getCurrentUser — Ambil data user yang sedang login berdasarkan session
   *
   * Alur:
   * 1. Dapatkan user dari sesi auth via getUser()
   * 2. Jika tidak ada sesi, kembalikan null
   * 3. Query profil dari tabel profiles dengan join study_programs
   * 4. Mapping ke domain User (email dari authUser.email)
   *
   * @returns User yang sedang login, atau null jika belum login
   */
  async getCurrentUser(): Promise<User | null> {
    return getCurrentUserCached(this);
  }

  /** Implementasi getCurrentUser (di-dedupe per request di bawah). */
  async loadCurrentUser(): Promise<User | null> {
    const authUser = await getSessionUser();
    if (!authUser) return null;
    const db = createDbClient();
    const { data: profile } = await db
      .from("profiles")
      .select(`
        id,
        users ( email ),
        full_name,
        role,
        identity_number,
        instansi,
        kelas,
        jurusan_id,
        avatar_url,
        approved,
        created_at,
        study_programs ( nama )
      `)
      .eq("id", authUser.id)
      .maybeSingle();
    if (!profile) return null;
    return this.mapToUser(profile, authUser.email);
  }

  /**
   * getUserById — Cari user berdasarkan UUID
   *
   * Alur:
   * 1. Query profil dari tabel profiles dengan join study_programs
   * 2. Filter berdasarkan id
   * 3. Mapping ke domain User (email dari profiles)
   *
   * @param id - UUID user yang dicari
   * @returns User atau null jika tidak ditemukan
   */
  async getUserById(id: string): Promise<User | null> {
    const db = createDbClient();

    const { data: profile } = await db
      .from("profiles")
      .select(`
        id,
        users ( email ),
        full_name,
        role,
        identity_number,
        instansi,
        kelas,
        jurusan_id,
        avatar_url,
        approved,
        created_at,
        study_programs ( nama )
      `)
      .eq("id", id)
      .single();

    if (!profile) return null;
    return this.mapToUser(profile);
  }

  /**
   * getUsersByRole — Ambil semua user dengan role tertentu, diurutkan berdasarkan nama
   *
   * @param role - Filter role: "siswa" | "pembimbing" | "admin"
   * @returns Array User dengan role tersebut
   */
  async getUsersByRole(role: UserRole): Promise<User[]> {
    const db = createDbClient();

    // Daftar per role memang diambil semua; paginasi melewati batas
    // max-rows PostgREST (sebelumnya terpotong diam-diam di 1000).
    const profiles = await fetchAllRows<any>((from, to) =>
      db
        .from("profiles")
        .select(`
        id,
        users ( email ),
        full_name,
        role,
        identity_number,
        instansi,
        kelas,
        jurusan_id,
        avatar_url,
        approved,
        created_at,
        study_programs ( nama )
      `)
        .eq("role", role)
        .order("full_name", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    );

    return profiles.map((p: any) => this.mapToUser(p));
  }

  /**
   * signIn — Login user dengan email & password
   *
   * Alur:
   * 1. Panggil db.auth.signInWithPassword
   * 2. Jika error → return pesan error generik (cegah user enumeration)
   * 3. Jika user_metadata.approved === false → logout & tolak dengan pesan spesifik
   * 4. Ambil data user via getCurrentUser
   *
   * @param email    - Email user
   * @param password - Password user
   * @returns Object berisi user yang login, atau pesan error
   */
  async signIn(email: string, password: string): Promise<{ user: User | null; error?: string }> {
    const { profile, error } = await verifyCredentials(email, password);
    if (error || !profile) return { user: null, error };
    if (profile.metadata?.blocked === true) {
      return { user: null, error: "AKUN_DIBLOKIR" };
    }
    if (profile.approved !== true) {
      // Sesi tetap dibuat agar user bisa melihat waiting-approval /
      // complete-profile; gerbang dashboard menolak yang belum approved.
      await createSession(profile.id);
      return { user: null, error: "AKUN_BELUM_DISETUJUI" };
    }
    await createSession(profile.id);
    const user = await this.getUserById(profile.id);
    return { user: user ?? this.mapToUser(profile, profile.email) };
  }

  /**
   * signUp — Registrasi user baru dari halaman pendaftaran
   *
   * Alur:
   * 1. Panggil db.auth.signUp dengan metadata (full_name, role)
   * 2. User akan terdaftar dengan status default (approved: false, di-handle trigger)
   * 3. Admin perlu menyetujui user sebelum bisa login
   *
   * @param input - Data registrasi (email, password, fullName, role)
   * @returns userId jika berhasil, atau pesan error
   */
  async signUp(input: CreateUserInput): Promise<{ userId?: string; error?: string }> {
    const { email, password, fullName, kelas, identityNumber, instansi, jurusanId, periode } = input;
    if (!isRegisterRole(input.role)) {
      return { error: "Peran tidak valid. Pendaftaran hanya untuk siswa atau pembimbing." };
    }
    try {
      const account = await createAccount({
        email,
        passwordHash: await hashPassword(password),
        profile: {
          full_name: fullName,
          role: input.role,
          approved: false,
          profile_completed: true,
          identity_number: identityNumber || null,
          kelas: kelas || null,
          instansi: instansi || null,
          school_name: (input as any).schoolName || null,
          jurusan_id: jurusanId || null,
          periode: periode || null,
          metadata: {},
        },
      });
      return { userId: account.id };
    } catch (err: any) {
      return { error: err?.code === "23505" ? "Email sudah terdaftar." : err?.message };
    }
  }

  /**
   * signOut — Hapus session user yang sedang login
   */
  async signOut(): Promise<void> {
    await destroySession();
  }

  /**
   * createUser — Admin membuat user baru (bypass approval, langsung aktif)
   *
   * Alur:
   * 1. Buat user via Neon Admin API (email_confirm: true)
   * 2. Update profil dengan data tambahan (identityNumber, instansi, kelas, jurusanId)
   * 3. Generate QR token permanen untuk presensi siswa
   *
   * @param input - Data user lengkap
   * @returns userId jika berhasil, atau pesan error
   */
  async createUser(input: CreateUserInput): Promise<{ userId: string; error?: string }> {
    let userId: string;
    try {
      const account = await createAccount({
        email: input.email,
        passwordHash: await hashPassword(input.password),
        profile: {
          full_name: input.fullName,
          role: input.role,
          approved: true,
          profile_completed: true,
          identity_number: input.identityNumber || null,
          instansi: input.instansi || null,
          school_name: input.schoolName || null,
          kelas: input.kelas || null,
          jurusan_id: input.jurusanId || null,
          periode: (input as any).periode || null,
          metadata: {},
        },
      });
      userId = account.id;
    } catch (err: any) {
      return { userId: "", error: err?.code === "23505" ? "Email sudah terdaftar." : "Gagal membuat akun: " + (err?.message || "") };
    }
    try {
      await generatePermanentStudentToken(userId, process.env.QR_SIGNING_SECRET!);
    } catch { /* non-critical */ }
    return { userId };
  }

  /**
   * updateProfile — Update data profil user
   *
   * Mapping field camelCase (domain) ke snake_case (database).
   * Hanya field yang disertakan dalam partial data yang akan diupdate.
   *
   * @param id   - UUID user yang akan diupdate
   * @param data - Partial data berisi field yang akan diubah
   * @returns Error message jika gagal, atau object kosong jika sukses
   */
  async updateProfile(id: string, data: Partial<User>): Promise<{ error?: string }> {
    const db = createDbClient();

    const updateData: Record<string, any> = {};
    if (data.fullName !== undefined) updateData.full_name = data.fullName;
    if (data.identityNumber !== undefined) updateData.identity_number = data.identityNumber;
    if (data.instansi !== undefined) updateData.instansi = data.instansi;
    if ((data as any).schoolName !== undefined) updateData.school_name = (data as any).schoolName;
    if (data.kelas !== undefined) updateData.kelas = data.kelas;
    if (data.jurusanId !== undefined) updateData.jurusan_id = data.jurusanId;
    if (data.role !== undefined) updateData.role = data.role;
    if ((data as any).avatarUrl !== undefined) updateData.avatar_url = (data as any).avatarUrl;

    if (Object.keys(updateData).length === 0) return {};

    let { error } = await db.from("profiles").update(updateData as any).eq("id", id);
    if (error && /school_name/.test(error.message)) {
      const { school_name, ...rest } = updateData;
      if (Object.keys(rest).length) ({ error } = await db.from("profiles").update(rest as any).eq("id", id));
      else error = null;
    }
    if (error) return { error: error.message };
    return {};
  }

  /**
   * getPendingUsers — Ambil daftar user yang belum disetujui admin
   *
   * Alur:
   * 1. Ambil semua user dari Auth API via admin.listUsers()
   * 2. Filter user dengan metadata approved !== true
   * 3. Ambil profil dari tabel profiles untuk user yang belum disetujui
   * 4. Gabungkan data auth + profil, return array terformat
   *
   * @returns Array PendingUser berisi user yang menunggu persetujuan
   */
  async getPendingUsers(): Promise<PendingUser[]> {
    const db = createDbClient();
    const { data: profiles } = await db
      .from("profiles")
      .select("id, full_name, role, created_at, metadata, users(email)")
      .eq("approved", false)
      .neq("role", "owner")
      .neq("role", "root")
      .order("created_at", { ascending: false });
    return (profiles || [])
      .filter((p: any) => p.metadata?.blocked !== true)
      .map((p: any) => ({
        id: p.id,
        email: p.users?.email || "",
        fullName: p.full_name || "—",
        role: p.role || "siswa",
        createdAt: p.created_at || new Date().toISOString(),
      }));
  }

  /**
   * approveUser — Setujui akun user
   * Update auth metadata + profiles.approved
   */
  async approveUser(userId: string): Promise<{ error?: string }> {
    const db = createDbClient();
    const { error } = await db.from("profiles").update({ approved: true }).eq("id", userId);
    if (error) return { error: "Gagal menyetujui user: " + error.message };
    return {};
  }

  async rejectUser(userId: string): Promise<{ error?: string }> {
    const db = createDbClient();
    const { data: profile } = await db.from("profiles").select("role").eq("id", userId).maybeSingle();
    if (profile?.role === "root" || profile?.role === "owner") {
      return { error: "Tidak dapat menolak akun root/owner." };
    }
    try {
      await deleteAccount(userId);
    } catch (err: any) {
      return { error: "Gagal menolak user: " + err.message };
    }
    return {};
  }

  async deleteUser(userId: string): Promise<{ error?: string }> {
    const db = createDbClient();
    const { data: profile } = await db.from("profiles").select("role").eq("id", userId).maybeSingle();
    if (profile?.role === "root" || profile?.role === "owner") {
      return { error: "Tidak dapat menghapus akun root/owner." };
    }
    try {
      await deleteAccount(userId);
    } catch (err: any) {
      return { error: "Gagal menghapus user: " + err.message };
    }
    return {};
  }

  async blockUser(userId: string): Promise<{ error?: string }> {
    const db = createDbClient();
    const { data: profile } = await db.from("profiles").select("role, metadata").eq("id", userId).maybeSingle();
    if (!profile) return { error: "User tidak ditemukan." };
    if (profile.role === "root" || profile.role === "owner") {
      return { error: "Tidak dapat memblokir akun root/owner." };
    }
    const metadata = { ...(profile.metadata || {}), blocked: true };
    const { error } = await db.from("profiles").update({ approved: false, metadata }).eq("id", userId);
    if (error) return { error: "Gagal memblokir user: " + error.message };
    await destroyAllSessions(userId);
    return {};
  }

  async unblockUser(userId: string): Promise<{ error?: string }> {
    const db = createDbClient();
    const { data: profile } = await db.from("profiles").select("metadata").eq("id", userId).maybeSingle();
    if (!profile) return { error: "User tidak ditemukan" };
    const metadata = { ...(profile.metadata || {}) };
    delete metadata.blocked;
    const { error } = await db.from("profiles").update({ approved: true, metadata }).eq("id", userId);
    if (error) return { error: "Gagal membuka blokir: " + error.message };
    return {};
  }

  async updateUserRole(userId: string, role: UserRole): Promise<{ error?: string }> {
    const db = createDbClient();
    const { data: profile } = await db.from("profiles").select("role").eq("id", userId).maybeSingle();
    if (!profile) return { error: "User tidak ditemukan." };
    if (profile.role === "root" || profile.role === "owner") {
      return { error: "Tidak dapat mengubah role akun root/owner." };
    }
    const updateData: Record<string, any> = { role };
    if (role === "pembimbing") updateData.approved = true;
    const { error } = await db.from("profiles").update(updateData).eq("id", userId);
    if (error) return { error: "Gagal mengubah role: " + error.message };
    return {};
  }

  /**
   * getAttendanceStats — Hitung statistik presensi untuk semua/siswa tertentu
   *
   * Alur:
   * 1. Hitung tanggal awal berdasarkan parameter days (default 30)
   * 2. Query semua profil siswa dengan filter opsional (studentId, name, kelas)
   * 3. Ambil data presensi + izin dalam rentang waktu (paralel)
   * 4. Filter jurusan secara client-side (karena dari relasi)
   * 5. Hitung hadir, telat, izin, sakit, alfa per siswa
   *
   * @param query - Filter: days, studentId, name, jurusan, kelas
   * @returns Array AttendanceStats berisi rekap per siswa
   */
  async getAttendanceStats(query: AttendanceStatsQuery): Promise<AttendanceStats[]> {
    const db = createDbClient();

    const days = query.days || 30;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    const start = startDate.toISOString().slice(0, 10);

    // Query siswa dengan filter opsional (jurusan_id/approved tidak
    // dipakai perhitungan, tidak diambil). Paginasi: siswa > 1000
    // sebelumnya terpotong diam-diam oleh max-rows PostgREST.
    const students = await fetchAllRows<any>((from, to) => {
      let studentsQuery = db
        .from("profiles")
        .select(`
        id,
        users ( email ),
        full_name,
        kelas,
        avatar_url,
        created_at,
        study_programs ( nama )
      `)
        .eq("role", "siswa");
      if (query.studentId) studentsQuery = studentsQuery.eq("id", query.studentId);
      if (query.name) studentsQuery = studentsQuery.ilike("full_name", `%${query.name}%`);
      if (query.kelas) studentsQuery = studentsQuery.ilike("kelas", `%${query.kelas}%`);
      return studentsQuery
        .order("full_name", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to);
    });

    // Bila filter menyempitkan ke sedikit siswa, batasi record/izin
    // ke siswa itu saja (.in) alih-alih memindai semua siswa.
    // Dibatasi 100 id agar URL query tidak kepanjangan.
    const filteredIds =
      query.studentId || query.name || query.kelas
        ? students.map((st: any) => st.id as string)
        : null;
    const restrictIds =
      filteredIds && filteredIds.length > 0 && filteredIds.length <= 100
        ? filteredIds
        : null;
    if (filteredIds && filteredIds.length === 0) return [];

    // Ambil data presensi & izin dalam rentang waktu (paralel,
    // berpaginasi: 30 hari x ratusan siswa mudah melewati 1000 baris
    // dan sebelumnya hitungan diam-diam kurang).
    const [records, leaves] = await Promise.all([
      fetchAllRows<any>((from, to) => {
        let q = db
          .from("attendance_records")
          .select("student_id, status, scanned_at")
          .gte("scanned_at", `${start}T00:00:00`);
        if (restrictIds) q = q.in("student_id", restrictIds);
        return q
          .order("scanned_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to);
      }),
      fetchAllRows<any>((from, to) => {
        let q = db
          .from("leave_requests")
          .select("student_id, type, start_date, end_date")
          .gte("end_date", start);
        if (restrictIds) q = q.in("student_id", restrictIds);
        return q
          .order("start_date", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to);
      }),
    ]);

    // Kelompokkan per siswa sekali (Map), bukan filter ulang
    // seluruh record untuk setiap siswa.
    const recordsByStudent = new Map<string, any[]>();
    for (const r of records) {
      const list = recordsByStudent.get(r.student_id);
      if (list) list.push(r);
      else recordsByStudent.set(r.student_id, [r]);
    }
    const leavesByStudent = new Map<string, any[]>();
    for (const l of leaves) {
      const list = leavesByStudent.get(l.student_id);
      if (list) list.push(l);
      else leavesByStudent.set(l.student_id, [l]);
    }

    // Hitung statistik untuk setiap siswa
    return (students as any[])
      .filter((student: any) => {
        // Filter jurusan dilakukan client-side karena berasal dari relasi
        if (query.jurusan) {
          const studentJurusan = student.study_programs?.nama;
          if (!studentJurusan?.toLowerCase().includes(query.jurusan.toLowerCase())) return false;
        }
        return true;
      })
      .map((student: any) => {
        // Hitung hadir & telat dari attendance_records
        const studentRecords = recordsByStudent.get(student.id) || [];
        const hadir = studentRecords.filter(r => r.status === "hadir").length;
        const telat = studentRecords.filter(r => r.status === "telat").length;

        // Hitung izin & sakit dari leave_requests (hitung jumlah hari)
        const studentLeaves = leavesByStudent.get(student.id) || [];
        let izin = 0;
        let sakit = 0;

        studentLeaves.forEach((leave: any) => {
          const s = new Date(leave.start_date);
          const e = new Date(leave.end_date);
          let dayCount = Math.ceil((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
          // Batasi agar tidak melebihi rentang awal
          const limitStart = new Date(start);
          if (s < limitStart) {
            dayCount = Math.ceil((e.getTime() - limitStart.getTime()) / (1000 * 60 * 60 * 24)) + 1;
          }
          if (leave.type === "izin") izin += dayCount;
          if (leave.type === "sakit") sakit += dayCount;
        });

        // Gunakan created_at siswa sebagai batas awal alpha terbaru
        const studentCreated = student.created_at ? new Date(student.created_at) : new Date(start);
        const effectiveStart = studentCreated > new Date(start) ? studentCreated : new Date(start);

        // Hitung alfa: sisa hari tanpa presensi dan tanpa izin
        const hasAnyRecords = (hadir + telat + izin + sakit) > 0;
        const endDate = new Date();
        let totalDays = Math.ceil((endDate.getTime() - effectiveStart.getTime()) / (1000 * 60 * 60 * 24));
        totalDays = Math.max(totalDays, 1);
        const alfa = hasAnyRecords ? Math.max(0, totalDays - (hadir + telat + izin + sakit)) : 0;

        return {
          studentId: student.id,
          fullName: student.full_name,
          kelas: student.kelas,
          jurusan: student.study_programs?.nama || null,
          avatarUrl: student.avatar_url || null,
          hadir,
          telat,
          izin,
          sakit,
          alfa,
          total: totalDays,
        };
      });
  }

  /**
   * getAllStudents — Ambil semua user dengan role siswa, lengkap dengan jurusan
   *
   * @returns Array User dengan role "siswa", diurutkan berdasarkan nama
   */
  async getAllStudents(): Promise<User[]> {
    const db = createDbClient();

    const profiles = await fetchAllRows<any>((from, to) =>
      db
        .from("profiles")
        .select(`
        id,
        users ( email ),
        full_name,
        role,
        identity_number,
        instansi,
        kelas,
        jurusan_id,
        avatar_url,
        approved,
        created_at,
        study_programs ( nama )
      `)
        .eq("role", "siswa")
        .order("full_name", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    );

    return profiles.map((p: any) => this.mapToUser(p));
  }
}

/*
 * Dedupe getCurrentUser per request: layout/page/action yang
 * memanggilnya berkali-kali dalam satu render hanya membayar satu
 * query profiles. Per-request saja, tidak lintas user.
 */
const getCurrentUserCached = cache(
  (repo: PgUserRepository): Promise<User | null> => repo.loadCurrentUser()
);
