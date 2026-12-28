/*
 * attendance-status.ts — Warna + aturan status presensi kalender.
 * ===============================================================
 * Satu sumber kebenaran warna status di kalender siswa/admin
 * (INSTRUKSI-EDIT: hadir/masuk = teal, izin = amber, sakit = pink/rose,
 * alfa = merah, libur = ungu/violet, event = biru; terlambat = abu,
 * sama dengan badge Telat dashboard admin + StudentCalendar lama).
 * Status TIDAK boleh hanya dibedakan warna: pemakai wajib
 * menampilkan label teks (chip/agenda/legenda).
 *
 * Aturan hari siswa:
 * - Record scan asli menang (hadir/telat), lalu izin/sakit/cuti
 *   yang DISETUJUI, lalu libur.
 * - Alfa hanya inferensi: hari kerja aktif (workDays jadwal global)
 *   yang sudah lewat, sesudah siswa bergabung, bukan libur, tanpa
 *   record/izin. Weekend/hari non-aktif/libur TIDAK alfa palsu.
 * - Tanggal record dihitung WIB (Asia/Jakarta), bukan UTC:
 *   scan 06:30 WIB = 23:30 UTC hari sebelumnya tetap hari WIB-nya.
 */

export type AttendanceStatusKey =
  | "hadir"
  | "telat"
  | "izin"
  | "sakit"
  | "cuti"
  | "alfa"
  | "libur";

export interface AttendanceStatusMeta {
  key: AttendanceStatusKey;
  label: string;
  /** Warna titik/chip (kontras cukup di latar bg). */
  dot: string;
  /** Latar sel/chip. */
  bg: string;
  /** Teks label di atas bg. */
  text: string;
  border: string;
}

export const ATTENDANCE_STATUS_META: Record<
  AttendanceStatusKey,
  AttendanceStatusMeta
> = {
  hadir: {
    key: "hadir",
    label: "Masuk",
    dot: "#0F766E",
    bg: "#E6F7F6",
    text: "#0F766E",
    border: "#0F766E",
  },
  telat: {
    key: "telat",
    label: "Terlambat",
    dot: "#6B7280",
    bg: "#F3F4F6",
    text: "#4B5563",
    border: "#6B7280",
  },
  izin: {
    key: "izin",
    label: "Izin",
    dot: "#D97706",
    bg: "#FFFBEB",
    text: "#B45309",
    border: "#D97706",
  },
  sakit: {
    key: "sakit",
    label: "Sakit",
    dot: "#0284C7",
    bg: "#F0F9FF",
    text: "#0369A1",
    border: "#0284C7",
  },
  cuti: {
    key: "cuti",
    label: "Cuti",
    dot: "#D97706",
    bg: "#FFFBEB",
    text: "#B45309",
    border: "#D97706",
  },
  alfa: {
    key: "alfa",
    label: "Alfa",
    dot: "#DC2626",
    bg: "#FEF2F2",
    text: "#B91C1C",
    border: "#DC2626",
  },
  libur: {
    key: "libur",
    label: "Libur PKL",
    dot: "#7C3AED",
    bg: "#F5F3FF",
    text: "#6D28D9",
    border: "#7C3AED",
  },
};

/** Warna event kalender (bukan status presensi). */
export const CALENDAR_EVENT_META = {
  label: "Event",
  dot: "#4338CA",
  bg: "#EEF2FF",
  text: "#3730A3",
  border: "#4338CA",
} as const;

/** Urutan legenda status presensi. */
export const ATTENDANCE_LEGEND_KEYS: AttendanceStatusKey[] = [
  "hadir",
  "telat",
  "izin",
  "sakit",
  "cuti",
  "alfa",
  "libur",
];

const wibFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Tanggal WIB (YYYY-MM-DD) dari timestamp/Date apa pun. */
export function wibDateString(input: Date | string): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "";
  // en-CA menghasilkan YYYY-MM-DD.
  return wibFormatter.format(d);
}

export function todayWib(now: Date = new Date()): string {
  return wibDateString(now);
}

/** Hari dalam minggu (0=Minggu..6=Sabtu) untuk string YYYY-MM-DD. */
export function weekdayOf(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export interface DayLeave {
  startDate: string;
  endDate: string;
  type: string;
}

export interface ResolveDayInput {
  dateStr: string;
  /** status record scan hari itu: "hadir" | "telat" | lainnya. */
  recordStatus?: string | null;
  leaves?: DayLeave[];
  isLibur?: boolean;
  todayStr: string;
  /** YYYY-MM-DD siswa bergabung; sebelum itu netral. */
  joinDate?: string | null;
  /** Hari aktif jadwal global, 0=Minggu..6=Sabtu. Default Sen-Jum. */
  workDays?: number[];
}

export function resolveStudentDayStatus(
  input: ResolveDayInput,
): AttendanceStatusMeta | null {
  const {
    dateStr,
    recordStatus,
    leaves = [],
    isLibur = false,
    todayStr,
    joinDate = null,
    workDays = [1, 2, 3, 4, 5],
  } = input;

  if (recordStatus === "hadir") return ATTENDANCE_STATUS_META.hadir;
  if (recordStatus === "telat") return ATTENDANCE_STATUS_META.telat;

  const leave = leaves.find(
    (l) => dateStr >= l.startDate && dateStr <= l.endDate,
  );
  if (leave) {
    if (leave.type === "sakit") return ATTENDANCE_STATUS_META.sakit;
    if (leave.type === "izin") return ATTENDANCE_STATUS_META.izin;
    if (leave.type === "cuti") return ATTENDANCE_STATUS_META.cuti;
  }

  if (isLibur) return ATTENDANCE_STATUS_META.libur;

  const isPastWorkDay =
    dateStr < todayStr &&
    (!joinDate || dateStr >= joinDate) &&
    workDays.includes(weekdayOf(dateStr));
  if (isPastWorkDay) return ATTENDANCE_STATUS_META.alfa;

  return null;
}

/** Peta tanggal WIB -> status record, dari baris scanned_at/status. */
export function recordStatusByWibDate(
  records: { scannedAt?: string; scanned_at?: string; status: string }[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const r of records) {
    const ts = r.scannedAt ?? r.scanned_at;
    if (!ts) continue;
    const dateStr = wibDateString(ts);
    if (!dateStr) continue;
    // Satu hari satu status: hadir menang atas telat bila dobel scan.
    const existing = map.get(dateStr);
    if (!existing || (existing === "telat" && r.status === "hadir")) {
      map.set(dateStr, r.status);
    }
  }
  return map;
}

export interface StaffDayCounts {
  hadir: number;
  telat: number;
  izin: number;
  sakit: number;
  cuti: number;
  alfa: number;
  /** Siswa yang terhitung hari itu (sudah bergabung). */
  total: number;
}

export interface StaffSummaryInput {
  /** Siswa dalam scope pemanggil. */
  students: { id: string; joinDate: string | null }[];
  /** Record bulan tampil: studentId + tanggal WIB + status. */
  records: { studentId: string; dateStr: string; status: string }[];
  /** Izin disetujui yang overlap bulan tampil. */
  leaves: (DayLeave & { studentId: string })[];
  liburDates: Set<string>;
  todayStr: string;
  workDays?: number[];
  year: number;
  month: number; // 1-12
}

/**
 * Ringkasan presensi per tanggal satu bulan untuk admin/pembimbing.
 * Hanya hitungan agregat yang keluar — tidak ada data per siswa.
 */
export function summarizeStaffMonth(
  input: StaffSummaryInput,
): Record<string, StaffDayCounts> {
  const workDays = input.workDays ?? [1, 2, 3, 4, 5];
  const daysInMonth = new Date(Date.UTC(input.year, input.month, 0)).getUTCDate();
  const recordByStudentDate = new Map<string, string>();
  for (const r of input.records) {
    const key = `${r.studentId}|${r.dateStr}`;
    const existing = recordByStudentDate.get(key);
    if (!existing || (existing === "telat" && r.status === "hadir")) {
      recordByStudentDate.set(key, r.status);
    }
  }
  const leavesByStudent = new Map<string, DayLeave[]>();
  for (const l of input.leaves) {
    const list = leavesByStudent.get(l.studentId) ?? [];
    list.push(l);
    leavesByStudent.set(l.studentId, list);
  }

  const result: Record<string, StaffDayCounts> = {};
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${input.year}-${String(input.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const counts: StaffDayCounts = {
      hadir: 0,
      telat: 0,
      izin: 0,
      sakit: 0,
      cuti: 0,
      alfa: 0,
      total: 0,
    };
    for (const student of input.students) {
      if (student.joinDate && dateStr < student.joinDate) continue;
      counts.total += 1;
      const status = resolveStudentDayStatus({
        dateStr,
        recordStatus: recordByStudentDate.get(`${student.id}|${dateStr}`),
        leaves: leavesByStudent.get(student.id) ?? [],
        isLibur: input.liburDates.has(dateStr),
        todayStr: input.todayStr,
        joinDate: student.joinDate,
        workDays,
      });
      if (status && status.key !== "libur") {
        counts[status.key] += 1;
      }
    }
    result[dateStr] = counts;
  }
  return result;
}
