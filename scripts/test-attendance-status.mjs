/*
 * Unit test warna + aturan status presensi kalender (tanpa I/O).
 * Jalankan: node scripts/test-attendance-status.mjs
 */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import assert from "node:assert";

execFileSync(
  "npx",
  [
    "tsc",
    "src/lib/attendance-status.ts",
    "--outDir", "/tmp/pkl-status-test",
    "--module", "commonjs",
    "--target", "es2020",
    "--skipLibCheck",
  ],
  { stdio: "inherit" }
);

const require = createRequire(import.meta.url);
const s = require("/tmp/pkl-status-test/attendance-status.js");

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log("PASS", name);
}

// 2026-12-23 = Rabu. todayStr tetap agar deterministik.
const TODAY = "2026-12-23";
const base = { todayStr: TODAY, joinDate: "2026-12-01", workDays: [1, 2, 3, 4, 5] };

check("warna status resmi kalender", () => {
  assert.equal(s.ATTENDANCE_STATUS_META.hadir.dot, "#0F766E"); // teal
  assert.equal(s.ATTENDANCE_STATUS_META.izin.dot, "#D97706"); // amber
  assert.equal(s.ATTENDANCE_STATUS_META.sakit.dot, "#0284C7"); // biru langit/sky
  assert.equal(s.ATTENDANCE_STATUS_META.alfa.dot, "#DC2626"); // merah
  assert.equal(s.ATTENDANCE_STATUS_META.telat.dot, "#6B7280"); // abu
  assert.equal(s.ATTENDANCE_STATUS_META.libur.dot, "#7C3AED"); // ungu/violet
});

check("tanggal record WIB bukan UTC", () => {
  // 23:30 UTC 22 Des = 06:30 WIB 23 Des.
  assert.equal(s.wibDateString("2026-12-22T23:30:00Z"), "2026-12-23");
  assert.equal(s.wibDateString("2026-12-23T16:59:00Z"), "2026-12-23");
  assert.equal(s.wibDateString("2026-12-23T17:00:00Z"), "2026-12-24");
});

check("record hadir/telat menang atas izin+libur", () => {
  const leaves = [{ startDate: "2026-12-22", endDate: "2026-12-22", type: "sakit" }];
  assert.equal(
    s.resolveStudentDayStatus({ ...base, dateStr: "2026-12-22", recordStatus: "hadir", leaves, isLibur: true }).key,
    "hadir"
  );
  assert.equal(
    s.resolveStudentDayStatus({ ...base, dateStr: "2026-12-22", recordStatus: "telat", leaves }).key,
    "telat"
  );
});

check("izin/sakit/cuti dari leave disetujui", () => {
  for (const type of ["izin", "sakit", "cuti"]) {
    const st = s.resolveStudentDayStatus({
      ...base,
      dateStr: "2026-12-22",
      leaves: [{ startDate: "2026-12-21", endDate: "2026-12-22", type }],
    });
    assert.equal(st.key, type);
  }
});

check("alfa hanya hari kerja lewat, bukan weekend/libur/masa depan", () => {
  // Selasa 22 Des 2026 lewat tanpa record = alfa.
  assert.equal(s.resolveStudentDayStatus({ ...base, dateStr: "2026-12-22" }).key, "alfa");
  // Minggu 20 + Sabtu 19 Des = netral.
  assert.equal(s.resolveStudentDayStatus({ ...base, dateStr: "2026-12-20" }), null);
  assert.equal(s.resolveStudentDayStatus({ ...base, dateStr: "2026-12-19" }), null);
  // Libur di hari kerja = libur, bukan alfa.
  assert.equal(
    s.resolveStudentDayStatus({ ...base, dateStr: "2026-12-22", isLibur: true }).key,
    "libur"
  );
  // Hari ini + masa depan tanpa record = netral.
  assert.equal(s.resolveStudentDayStatus({ ...base, dateStr: TODAY }), null);
  assert.equal(s.resolveStudentDayStatus({ ...base, dateStr: "2026-12-24" }), null);
  // Sebelum bergabung = netral.
  assert.equal(
    s.resolveStudentDayStatus({ ...base, dateStr: "2026-11-30", joinDate: "2026-12-01" }),
    null
  );
  // Hari aktif custom: Sabtu aktif -> Sabtu lewat bisa alfa.
  assert.equal(
    s.resolveStudentDayStatus({ ...base, dateStr: "2026-12-19", workDays: [1, 2, 3, 4, 5, 6] }).key,
    "alfa"
  );
});

check("peta record per tanggal WIB, hadir menang dobel scan", () => {
  const map = s.recordStatusByWibDate([
    { scannedAt: "2026-12-22T23:30:00Z", status: "telat" },
    { scanned_at: "2026-12-23T01:00:00Z", status: "hadir" },
  ]);
  assert.equal(map.get("2026-12-23"), "hadir");
  assert.equal(map.size, 1);
});

check("ringkasan staff per tanggal scope + alfa inferensi", () => {
  const summary = s.summarizeStaffMonth({
    students: [
      { id: "a", joinDate: "2026-12-01" },
      { id: "b", joinDate: "2026-12-01" },
      { id: "c", joinDate: "2026-12-01" },
      { id: "d", joinDate: "2026-12-22" }, // baru gabung 22
    ],
    records: [
      { studentId: "a", dateStr: "2026-12-22", status: "hadir" },
      { studentId: "b", dateStr: "2026-12-22", status: "telat" },
    ],
    leaves: [
      { studentId: "c", startDate: "2026-12-22", endDate: "2026-12-22", type: "sakit" },
    ],
    liburDates: new Set(["2026-12-21"]),
    todayStr: TODAY,
    workDays: [1, 2, 3, 4, 5],
    year: 2026,
    month: 12,
  });
  assert.deepEqual(summary["2026-12-22"], {
    hadir: 1, telat: 1, izin: 0, sakit: 1, cuti: 0, alfa: 1, total: 4,
  });
  // Libur: tidak ada alfa, total tetap siswa bergabung.
  assert.equal(summary["2026-12-21"].alfa, 0);
  assert.equal(summary["2026-12-21"].total, 3);
  // Weekend: alfa 0.
  assert.equal(summary["2026-12-20"].alfa, 0);
});

console.log(`\n${passed}/7 PASS`);
