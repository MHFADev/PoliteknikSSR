/*
 * demo-store.ts — Store in-memory untuk PKL_DEMO_MODE=1.
 * Data contoh realistis untuk uji UI & harness login/dashboard tanpa
 * Neon. BUKAN pengganti database: hilang saat restart, satu proses.
 *
 * Skema kanonis: identitas di users, profil PKL di profiles
 * (profiles.id = users.id), sesi di sessions app='pkl'.
 * Akun demo (password semua: demo1234):
 *   siswa@demo.local        (siswa, approved)
 *   pembimbing@demo.local   (pembimbing, approved)
 *   admin@demo.local        (admin, approved)
 *   owner@demo.local        (owner, approved)
 *   root@demo.local         (root, approved)
 *   pending@demo.local      (siswa, BELUM approved → waiting-approval)
 */

// bcrypt hash dari "demo1234" (cost 10) — hanya untuk akun demo lokal.
const DEMO_PASSWORD_HASH =
  "$2b$10$MZxsg.KhnGjyyfs7reBci.XM5ZDsJj356qtPXIv8N6WbmeT7guKRa";

export type DemoRow = Record<string, any>;
export type DemoTables = Record<string, DemoRow[]>;

const now = () => new Date().toISOString();
const today = () => {
  // Tanggal WIB (Asia/Jakarta) agar presensi/kalender demo masuk akal.
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
};

export const DEMO_IDS = {
  jurusan: "11111111-1111-4111-8111-111111111111",
  siswa: "22222222-2222-4222-8222-222222222222",
  pembimbing: "33333333-3333-4333-8333-333333333333",
  admin: "44444444-4444-4444-8444-444444444444",
  owner: "55555555-5555-4555-8555-555555555555",
  root: "66666666-6666-4666-8666-666666666666",
  pending: "77777777-7777-4777-8777-777777777777",
  lokasi: "88888888-8888-4888-8888-888888888888",
  sesi: "99999999-9999-4999-8999-999999999999",
} as const;

function seed(): DemoTables {
  const t = today();
  const user = (email: string, id: string): DemoRow => ({
    id,
    email,
    password_hash: DEMO_PASSWORD_HASH,
    password_algo: "bcrypt",
    must_reset_password: false,
    email_verified_at: null,
    is_active: true,
    failed_login_count: 0,
    locked_until: null,
    last_login_at: null,
    legacy_supabase_user_id: null,
    created_at: now(),
    updated_at: now(),
  });
  const profile = (p: Partial<DemoRow>): DemoRow => ({
    identity_number: null,
    instansi: null,
    kelas: null,
    jurusan_id: null,
    periode: null,
    avatar_url: null,
    approved: true,
    profile_completed: true,
    metadata: {},
    created_at: now(),
    updated_at: now(),
    ...p,
  });
  return {
    study_programs: [
      { id: DEMO_IDS.jurusan, nama: "TKJ", kode: "TKJ", school_name: "SMK Persada Husada Indonesia", created_at: now() },
      { id: "11111111-1111-4111-8111-111111111112", nama: "TKJ", kode: "TKJ-2", school_name: "SMK Contoh Lain", created_at: now() },
    ],
    classes: [
      { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", nama: "10", created_at: now() },
      { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2", nama: "11", created_at: now() },
      { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3", nama: "12", created_at: now() },
    ],
    users: [
      user("siswa@demo.local", DEMO_IDS.siswa),
      user("pembimbing@demo.local", DEMO_IDS.pembimbing),
      user("admin@demo.local", DEMO_IDS.admin),
      user("owner@demo.local", DEMO_IDS.owner),
      user("root@demo.local", DEMO_IDS.root),
      user("pending@demo.local", DEMO_IDS.pending),
    ],
    profiles: [
      profile({ id: DEMO_IDS.siswa, full_name: "Siswa Demo", role: "siswa", identity_number: "2026001", instansi: "PT Demo Teknologi", school_name: "SMK Persada Husada Indonesia", kelas: "12", jurusan_id: DEMO_IDS.jurusan, periode: "Jan–Jun 2026" }),
      profile({ id: DEMO_IDS.pembimbing, full_name: "Pembimbing Demo", role: "pembimbing", identity_number: "NIDN-001", jurusan_id: DEMO_IDS.jurusan }),
      profile({ id: DEMO_IDS.admin, full_name: "Admin Demo", role: "admin" }),
      profile({ id: DEMO_IDS.owner, full_name: "Owner Demo", role: "owner" }),
      profile({ id: DEMO_IDS.root, full_name: "Root Demo", role: "root" }),
      profile({ id: DEMO_IDS.pending, full_name: "Pendaftar Demo", role: "siswa", approved: false, kelas: "12", jurusan_id: DEMO_IDS.jurusan }),
    ],
    sessions: [],
    oauth_accounts: [],
    login_attempts: [],
    password_reset_tokens: [],
    student_mentors: [
      { student_id: DEMO_IDS.siswa, mentor_id: DEMO_IDS.pembimbing, assigned_at: now() },
    ],
    mentor_settings: [
      { mentor_id: DEMO_IDS.pembimbing, entry_time: "07:00", late_time: "08:00", work_days: [1, 2, 3, 4, 5], updated_at: now() },
    ],
    app_settings: [
      { id: 1, entry_time: "07:00", late_time: "08:00", checkout_time: "17:00", qr_expiry_hours: 12, work_days: [1, 2, 3, 4, 5], max_gps_accuracy_m: 100, updated_at: now(), updated_by: DEMO_IDS.admin },
    ],
    allowed_locations: [
      { id: DEMO_IDS.lokasi, nama: "Kampus Demo", latitude: -6.2, longitude: 106.816666, radius_meters: 150, created_at: now(), updated_at: now() },
    ],
    attendance_sessions: [
      { id: DEMO_IDS.sesi, session_date: t, token: "demo-session-token", expires_at: new Date(Date.now() + 12 * 3600e3).toISOString(), created_by: DEMO_IDS.admin, created_at: now() },
    ],
    attendance_records: [
      { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1", session_id: DEMO_IDS.sesi, student_id: DEMO_IDS.siswa, status: "hadir", scanned_at: now(), latitude: -6.2, longitude: 106.816666, gps_accuracy_m: 12, distance_m: 5, location_id: DEMO_IDS.lokasi, location_name: "Kampus Demo" },
    ],
    leave_requests: [
      { id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1", student_id: DEMO_IDS.siswa, type: "izin", reason: "Keperluan keluarga (demo)", start_date: t, end_date: t, proof_path: null, proof_url: null, status: "pending", reviewed_by: null, reviewed_at: null, review_note: null, created_at: now() },
    ],
    logbook_entries: [
      { id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1", student_id: DEMO_IDS.siswa, entry_date: t, content: "Kegiatan demo: mempelajari alur kerja dan membuat catatan.", photo_url: null, grade: null, feedback: null, graded_by: null, graded_at: null, created_at: now(), updated_at: now() },
    ],
    calendar_events: [
      { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1", title: "Libur Demo", description: "Hari libur contoh", event_date: t, end_date: null, tipe: "libur", student_id: null, created_by: DEMO_IDS.admin, created_at: now() },
      { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2", title: "Presentasi PKL Demo", description: null, event_date: t, end_date: null, tipe: "event", student_id: DEMO_IDS.siswa, created_by: DEMO_IDS.admin, created_at: now() },
    ],
    announcements: [
      { id: "ffffffff-ffff-4fff-8fff-fffffffffff1", title: "Pengumuman Demo", content: "Ini pengumuman contoh mode demo.", broadcast_to_all: true, created_by: DEMO_IDS.admin, created_at: now() },
    ],
    announcement_recipients: [],
    notifications: [
      { id: "12121212-1212-4212-8212-121212121212", user_id: DEMO_IDS.siswa, title: "Selamat datang", message: "Notifikasi contoh mode demo.", link: null, is_read: false, created_at: now() },
    ],
    student_documents: [],
  };
}

const globalForDemo = globalThis as unknown as { __pklDemoTables?: DemoTables };

export function getDemoTables(): DemoTables {
  if (!globalForDemo.__pklDemoTables) {
    globalForDemo.__pklDemoTables = seed();
  }
  return globalForDemo.__pklDemoTables;
}

/** Hanya untuk test/harness: reset ke seed awal. */
export function resetDemoTables(): void {
  globalForDemo.__pklDemoTables = seed();
}
