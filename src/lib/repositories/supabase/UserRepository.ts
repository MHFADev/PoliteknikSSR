// ============================================================
// SupabaseUserRepository — Implementasi IUserRepository
// ============================================================
// Mengelola operasi CRUD user, autentikasi, dan statistik
// presensi dengan Supabase sebagai backend database.
//
// POLA IMPLEMENTASI:
// - getClient()       → createClient()       (anon key, session cookie)
// - getAdminClient()  → createAdminClient()  (service role, bypass RLS)
// - Mapping snake_case (db) → camelCase (domain) lewat mapToUser()
// - Join study_programs untuk mendapatkan studyProgramName
// - Email dari auth.users (tersedia di getCurrentUser via session)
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
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/guard";
import { fetchAllRows } from "../paginate";
import { generatePermanentStudentToken } from "@/lib/qr-token";
import { isRegisterRole } from "@/lib/auth/guard-rules";

export class SupabaseUserRepository implements IUserRepository {
  /**
   * getClient — Buat Supabase client untuk operasi umum (anon key + session)
   * Setiap method harus membuat instance baru karena dependency cookies().
   */
  private getClient() {
    return createClient();
  }

  /**
   * getAdminClient — Buat Supabase client dengan service role (bypass RLS)
   * Digunakan untuk operasi administratif: buat user, approve, reject, dll.
   */
  private getAdminClient() {
    return createAdminClient();
  }

  /**
   * mapToUser — Mapping row database (snake_case) ke domain type User (camelCase)
   * @param profile - Row dari tabel profiles (bisa termasuk join study_programs)
   * @param email   - Email dari auth.users (opsional, default "")
   * @returns User domain object
   */
  private mapToUser(profile: any, email?: string): User {
    return {
      id: profile.id,
      email: email || "",
      fullName: profile.full_name || "",
      role: profile.role || "siswa",
      identityNumber: profile.identity_number || null,
      instansi: profile.instansi || null,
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
    const supabase = this.getClient();

    // Berbagi hasil auth.getUser() dengan requireCaller dalam request
    // yang sama (getProfile memanggil keduanya berurutan).
    const authUser = await getSessionUser();
    if (!authUser) return null;

    const { data: profile } = await supabase
      .from("profiles")
      .select(`
        id,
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
      .single();

    if (profile) return this.mapToUser(profile, authUser.email);

    // Profile tidak ditemukan — buat dari metadata auth (fallback)
    // Ini mencegah "Sesi login tidak ditemukan" untuk akun yang profile-nya
    // tidak terbuat otomatis oleh trigger on_auth_user_created.
    console.warn("[getCurrentUser] Profile not found for user", authUser.id, "- creating from auth metadata");
    const meta = authUser.user_metadata || {};
    const adminClient = this.getAdminClient();
    const { error: insertError } = await adminClient.from("profiles").upsert({
      id: authUser.id,
      full_name: meta.full_name || authUser.email?.split("@")[0] || "Pengguna",
      role: ["siswa", "pembimbing"].includes(meta.role) ? meta.role : "siswa",
      approved: false,
      created_at: authUser.created_at || new Date().toISOString(),
    }).eq("id", authUser.id);

    if (insertError) {
      console.error("[getCurrentUser] Gagal membuat profile:", insertError.message);
      return null;
    }

    // Ambil ulang setelah insert
    const { data: freshProfile } = await adminClient
      .from("profiles")
      .select(`
        id,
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
      .single();

    if (!freshProfile) return null;
    return this.mapToUser(freshProfile, authUser.email);
  }

  /**
   * getUserById — Cari user berdasarkan UUID
   *
   * Alur:
   * 1. Query profil dari tabel profiles dengan join study_programs
   * 2. Filter berdasarkan id
   * 3. Mapping ke domain User (tanpa email karena tidak join auth.users)
   *
   * @param id - UUID user yang dicari
   * @returns User atau null jika tidak ditemukan
   */
  async getUserById(id: string): Promise<User | null> {
    const supabase = this.getClient();

    const { data: profile } = await supabase
      .from("profiles")
      .select(`
        id,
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
    const supabase = this.getClient();

    // Daftar per role memang diambil semua; paginasi melewati batas
    // max-rows PostgREST (sebelumnya terpotong diam-diam di 1000).
    const profiles = await fetchAllRows<any>((from, to) =>
      supabase
        .from("profiles")
        .select(`
        id,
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
   * 1. Panggil supabase.auth.signInWithPassword
   * 2. Jika error → return pesan error generik (cegah user enumeration)
   * 3. Jika user_metadata.approved === false → logout & tolak dengan pesan spesifik
   * 4. Ambil data user via getCurrentUser
   *
   * @param email    - Email user
   * @param password - Password user
   * @returns Object berisi user yang login, atau pesan error
   */
  async signIn(email: string, password: string): Promise<{ user: User | null; error?: string }> {
    const supabase = this.getClient();

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      console.error("[signIn] Supabase auth error:", error.message, error.status);
      if (error.message?.includes("Email not confirmed") || error.message?.includes("email_not_confirmed")) {
        return { user: null, error: "Email belum dikonfirmasi. Cek inbox email kamu untuk tautan konfirmasi, atau hubungi admin." };
      }
      if (error.message?.includes("Invalid login credentials")) {
        return { user: null, error: "Email atau kata sandi salah. Pastikan email dan password benar." };
      }
      return { user: null, error: "Gagal login: " + error.message };
    }

    // Cari profil di DB — jika tidak ada, buat dari data auth user
    const authUser = data.user;
    const adminClient = this.getAdminClient();
    const { data: existingProfile } = await adminClient
      .from("profiles")
      .select("id, full_name, role, identity_number, instansi, kelas, jurusan_id, avatar_url, approved, created_at, study_programs(nama)")
      .eq("id", authUser.id)
      .single();

    if (existingProfile) {
      if (existingProfile.approved !== true) {
        await supabase.auth.signOut();
        return { user: null, error: "AKUN_BELUM_DISETUJUI" };
      }
      return { user: this.mapToUser(existingProfile, authUser.email) };
    }

    // Profile tidak ditemukan — buat dari metadata auth
    const meta = authUser.user_metadata || {};
    const { error: insertError } = await adminClient.from("profiles").upsert({
      id: authUser.id,
      full_name: meta.full_name || authUser.email?.split("@")[0] || "User",
      // Metadata bisa diubah user sendiri: hanya role registrasi yang
      // boleh dipercaya di sini, selain itu paksa siswa + belum approved.
      role: isRegisterRole(meta.role) ? meta.role : "siswa",
      approved: false,
      created_at: authUser.created_at || new Date().toISOString(),
    }).eq("id", authUser.id);

    if (insertError) {
      console.error("[signIn] Gagal membuat profile:", insertError.message);
      return { user: null, error: "Gagal memuat profil pengguna." };
    }

    // Ambil ulang setelah insert (supaya dapat field lain seperti study_programs)
    const { data: freshProfile } = await adminClient
      .from("profiles")
      .select("id, full_name, role, identity_number, instansi, kelas, jurusan_id, avatar_url, approved, created_at, study_programs(nama)")
      .eq("id", authUser.id)
      .single();

    await supabase.auth.signOut();
    return { user: null, error: "AKUN_BELUM_DISETUJUI" };
  }

  /**
   * signUp — Registrasi user baru dari halaman pendaftaran
   *
   * Alur:
   * 1. Panggil supabase.auth.signUp dengan metadata (full_name, role)
   * 2. User akan terdaftar dengan status default (approved: false, di-handle trigger)
   * 3. Admin perlu menyetujui user sebelum bisa login
   *
   * @param input - Data registrasi (email, password, fullName, role)
   * @returns userId jika berhasil, atau pesan error
   */
  async signUp(input: CreateUserInput): Promise<{ userId?: string; error?: string }> {
    const { email, password, fullName, kelas, identityNumber, instansi, jurusanId, periode } = input;
    // Registrasi publik: role hanya siswa/pembimbing, apa pun yang
    // dikirim pemanggil. Akun selalu lahir belum disetujui.
    if (!isRegisterRole(input.role)) {
      return { error: "Peran tidak valid. Pendaftaran hanya untuk siswa atau pembimbing." };
    }
    const role = input.role;
    const supabase = this.getAdminClient();

    const metadata: Record<string, any> = {
      full_name: fullName,
      role,
      approved: false,
    };
    if (kelas) metadata.kelas = kelas;
    if (jurusanId) metadata.jurusan_id = jurusanId;
    if (periode) metadata.periode = periode;

    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: metadata,
    });

    if (error) return { error: error.message };
    if (!data.user) return { error: "Gagal membuat akun." };

    // Trigger handle_new_user membuat baris profil dengan role dipaksa
    // 'siswa' + approved=false (metadata tidak dipercaya di DB).
    // Jadi role pilihan pendaftar (siswa/pembimbing) ditulis eksplisit
    // di sini via admin client (bypass RLS), approved tetap false.
    const admin = this.getAdminClient();
    const updateData: any = { role, full_name: fullName };
    if (identityNumber) updateData.identity_number = identityNumber;
    if (kelas) updateData.kelas = kelas;
    if (instansi) updateData.instansi = instansi;
    if (jurusanId) updateData.jurusan_id = jurusanId;
    if (periode) updateData.periode = periode;
    updateData.approved = false;

    const { error: profileError } = await admin
      .from("profiles")
      .upsert({ id: data.user.id, ...updateData });

    if (profileError) {
      console.error("signUp: gagal menyimpan data profil tambahan:", profileError.message);
    }

    return { userId: data.user.id };
  }

  /**
   * signOut — Hapus session user yang sedang login
   */
  async signOut(): Promise<void> {
    const supabase = this.getClient();
    await supabase.auth.signOut();
  }

  /**
   * createUser — Admin membuat user baru (bypass approval, langsung aktif)
   *
   * Alur:
   * 1. Buat user via Supabase Admin API (email_confirm: true)
   * 2. Update profil dengan data tambahan (identityNumber, instansi, kelas, jurusanId)
   * 3. Generate QR token permanen untuk presensi siswa
   *
   * @param input - Data user lengkap
   * @returns userId jika berhasil, atau pesan error
   */
  async createUser(input: CreateUserInput): Promise<{ userId: string; error?: string }> {
    const supabase = this.getAdminClient();

    const { data: { user: authUser }, error: authError } = await supabase.auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: true,
      user_metadata: {
        full_name: input.fullName,
        role: input.role,
        approved: true,
      },
    });

    if (authError || !authUser) {
      return { userId: "", error: "Gagal membuat akun: " + (authError?.message || "") };
    }

    // Update profil eksplisit: trigger handle_new_user memaksa
    // role='siswa' + approved=false dan tidak percaya metadata, jadi
    // role + approved=true jalur admin resmi ditulis di sini.
    const { error: profileError } = await supabase
      .from("profiles")
      .upsert({
        id: authUser.id,
        full_name: input.fullName,
        role: input.role,
        approved: true,
        identity_number: input.identityNumber || null,
        instansi: input.instansi || null,
        kelas: input.kelas || null,
        jurusan_id: input.jurusanId || null,
      });

    if (profileError) {
      return { userId: authUser.id, error: "Gagal menyimpan data: " + profileError.message };
    }

    // Generate QR token permanen — tidak kritis jika gagal
    try {
      await generatePermanentStudentToken(authUser.id, process.env.QR_SIGNING_SECRET!);
    } catch {
      // non-critical, user bisa generate QR ulang nanti
    }

    return { userId: authUser.id };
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
    const supabase = this.getAdminClient();

    const updateData: Record<string, any> = {};
    if (data.fullName !== undefined) updateData.full_name = data.fullName;
    if (data.identityNumber !== undefined) updateData.identity_number = data.identityNumber;
    if (data.instansi !== undefined) updateData.instansi = data.instansi;
    if (data.kelas !== undefined) updateData.kelas = data.kelas;
    if (data.jurusanId !== undefined) updateData.jurusan_id = data.jurusanId;
    if (data.role !== undefined) updateData.role = data.role;
    if ((data as any).avatarUrl !== undefined) updateData.avatar_url = (data as any).avatarUrl;

    if (Object.keys(updateData).length === 0) return {};

    const { error } = await supabase.from("profiles").update(updateData as any).eq("id", id);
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
    const supabase = this.getAdminClient();

    const { data, error } = await supabase.auth.admin.listUsers();
    if (error || !data?.users) return [];

    // Filter user yang belum disetujui (approved !== true), kecuali owner, root & blocked
    const pendingIds = data.users
      .filter((u) => u.user_metadata?.approved !== true
        && !["owner", "root"].includes(u.user_metadata?.role)
        && u.user_metadata?.blocked !== true)
      .map((u) => u.id);

    if (pendingIds.length === 0) return [];

    // Ambil profil untuk user yang belum disetujui
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name, role, created_at")
      .in("id", pendingIds)
      .neq("role", "owner")
      .neq("role", "root");

    // Gabungkan data auth dengan profil (Map, bukan find berulang)
    const authById = new Map(data.users.map((u) => [u.id, u]));
    const profileById = new Map((profiles || []).map((p) => [p.id, p]));
    return pendingIds.map((id) => {
      const authUser = authById.get(id);
      const profile = profileById.get(id);
      return {
        id,
        email: authUser?.email || "",
        fullName: profile?.full_name || authUser?.user_metadata?.full_name || "—",
        role: profile?.role || authUser?.user_metadata?.role || "siswa",
        createdAt: profile?.created_at || authUser?.created_at || new Date().toISOString(),
      };
    });
  }

  /**
   * approveUser — Setujui akun user
   * Update auth metadata + profiles.approved
   */
  async approveUser(userId: string): Promise<{ error?: string }> {
    const supabase = this.getAdminClient();

    const { error } = await supabase.auth.admin.updateUserById(userId, {
      user_metadata: { approved: true },
    });
    if (error) return { error: "Gagal menyetujui user: " + error.message };

    // Sync ke profiles table juga
    await supabase.from("profiles").update({ approved: true }).eq("id", userId);
    return {};
  }

  /**
   * rejectUser — Tolak akun user (hapus dari Auth + profiles)
   */
  async rejectUser(userId: string): Promise<{ error?: string }> {
    const supabase = this.getAdminClient();

    // Cek apakah user adalah root — root tidak bisa ditolak
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).single();
    if (profile?.role === "root" || profile?.role === "owner") {
      return { error: "Tidak dapat menolak akun root/owner." };
    }

    // Hapus dari profiles dulu (agar foreign key tidak bermasalah)
    await supabase.from("profiles").delete().eq("id", userId);

    const { error } = await supabase.auth.admin.deleteUser(userId, true);
    if (error) return { error: "Gagal menolak user: " + error.message };
    return {};
  }

  /**
   * deleteUser — Hapus akun user (auth + profiles)
   */
  async deleteUser(userId: string): Promise<{ error?: string }> {
    const supabase = this.getAdminClient();

    // Cek apakah user adalah root — root tidak bisa dihapus
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).single();
    if (profile?.role === "root" || profile?.role === "owner") {
      return { error: "Tidak dapat menghapus akun root/owner." };
    }

    // Hapus dari profiles dulu
    const { error: profileError } = await supabase.from("profiles").delete().eq("id", userId);
    if (profileError) {
      console.error("[deleteUser] Gagal hapus profile:", profileError.message);
    }

    // Hapus dari auth.users
    const { error } = await supabase.auth.admin.deleteUser(userId, true);
    if (error) return { error: "Gagal menghapus user: " + error.message };
    return {};
  }

  /**
   * blockUser — Blokir user (set approved = false di metadata + profiles)
   */
  async blockUser(userId: string): Promise<{ error?: string }> {
    const supabase = this.getAdminClient();

    // Cek apakah user adalah root — root tidak bisa diblokir
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).single();
    if (profile?.role === "root" || profile?.role === "owner") {
      return { error: "Tidak dapat memblokir akun root/owner." };
    }

    const { data: existing } = await supabase.auth.admin.getUserById(userId);
    const meta = { ...(existing?.user?.user_metadata || {}), approved: false, blocked: true };
    const { error } = await supabase.auth.admin.updateUserById(userId, {
      user_metadata: meta,
    });
    if (error) return { error: "Gagal memblokir user: " + error.message };

    // Sync ke profiles
    await supabase.from("profiles").update({ approved: false }).eq("id", userId);

    // Paksa logout semua sesi user yang sedang aktif
    await supabase.auth.admin.signOut(userId);

    return {};
  }

  /**
   * unblockUser — Buka blokir user (set approved = true di metadata + profiles)
   */
  async unblockUser(userId: string): Promise<{ error?: string }> {
    const supabase = this.getAdminClient();

    // Ambil metadata existing dulu, jangan timpa semua
    const { data: existing } = await supabase.auth.admin.getUserById(userId);
    if (!existing?.user) return { error: "User tidak ditemukan" };

    const meta: Record<string, any> = { ...existing.user.user_metadata, approved: true };
    delete meta.blocked;
    const { error } = await supabase.auth.admin.updateUserById(userId, {
      user_metadata: meta,
    });
    if (error) return { error: "Gagal membuka blokir: " + error.message };

    // Sync ke profiles
    await supabase.from("profiles").update({ approved: true }).eq("id", userId);
    return {};
  }

  /**
   * updateUserRole — Ganti role user
   */
  async updateUserRole(userId: string, role: UserRole): Promise<{ error?: string }> {
    const supabase = this.getAdminClient();

    // Cek apakah user adalah root — root tidak bisa diubah role-nya
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).single();
    if (profile?.role === "root" || profile?.role === "owner") {
      return { error: "Tidak dapat mengubah role akun root/owner." };
    }

    // Baca metadata existing dulu, jangan timpa semua
    const { data: existing } = await supabase.auth.admin.getUserById(userId);
    if (!existing?.user) return { error: "User tidak ditemukan." };
    const meta: Record<string, any> = { ...existing.user.user_metadata, role };
    if (role === "pembimbing") meta.approved = true;
    const { error } = await supabase.auth.admin.updateUserById(userId, {
      user_metadata: meta,
    });
    if (error) return { error: "Gagal mengubah role: " + error.message };
    // Update juga di profiles table
    const updateData: Record<string, any> = { role };
    if (role === "pembimbing") updateData.approved = true;
    const { error: profileError } = await supabase.from("profiles").update(updateData as any).eq("id", userId);
    if (profileError) console.error("[updateUserRole] profile update error:", profileError.message);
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
    const supabase = this.getAdminClient();

    const days = query.days || 30;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    const start = startDate.toISOString().slice(0, 10);

    // Query siswa dengan filter opsional (jurusan_id/approved tidak
    // dipakai perhitungan, tidak diambil). Paginasi: siswa > 1000
    // sebelumnya terpotong diam-diam oleh max-rows PostgREST.
    const students = await fetchAllRows<any>((from, to) => {
      let studentsQuery = supabase
        .from("profiles")
        .select(`
        id,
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
        let q = supabase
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
        let q = supabase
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
    const supabase = this.getClient();

    const profiles = await fetchAllRows<any>((from, to) =>
      supabase
        .from("profiles")
        .select(`
        id,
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
  (repo: SupabaseUserRepository): Promise<User | null> => repo.loadCurrentUser()
);
