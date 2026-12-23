/*
 * Unit test aturan presensi GPS + jadwal + redirect aman (tanpa I/O).
 * Jalankan: node scripts/test-attendance-rules.mjs
 */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import assert from "node:assert";

execFileSync(
  "npx",
  [
    "tsc",
    "src/lib/attendance-rules.ts",
    "src/lib/auth/guard-rules.ts",
    "--outDir", "/tmp/pkl-attendance-test",
    "--module", "commonjs",
    "--target", "es2020",
    "--skipLibCheck",
  ],
  { stdio: "inherit" }
);

const require = createRequire(import.meta.url);
const r = require("/tmp/pkl-attendance-test/attendance-rules.js");

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log("PASS", name);
}

const point = { id: "loc1", nama: "Kampus SSR", latitude: -6.2, longitude: 106.8, radiusMeters: 100 };

check("di dalam radius diizinkan + jarak disebut", () => {
  const v = r.evaluateGeofence([point], -6.2005, 106.8, 12); // ~56 m
  assert.equal(v.allowed, true);
  assert.equal(v.reason, "inside");
  assert.ok(v.distanceMeters > 40 && v.distanceMeters < 70, String(v.distanceMeters));
  assert.equal(v.radiusMeters, 100);
});

check("di luar radius ditolak + pesan jarak vs radius", () => {
  const v = r.evaluateGeofence([point], -6.21, 106.8, 10); // ~1112 m
  assert.equal(v.allowed, false);
  assert.equal(v.reason, "outside");
  assert.match(v.message, /radius diizinkan 100 m/);
  assert.ok(v.distanceMeters > 1000);
});

check("tanpa titik lokasi ditolak, bukan izin bebas", () => {
  const v = r.evaluateGeofence([], -6.2, 106.8, 10);
  assert.equal(v.allowed, false);
  assert.equal(v.reason, "no-location");
});

check("koordinat kosong/invalid ditolak", () => {
  assert.equal(r.evaluateGeofence([point], undefined, undefined).allowed, false);
  assert.equal(r.evaluateGeofence([point], 0, 0).allowed, false);
  assert.equal(r.evaluateGeofence([point], "x", 106.8).allowed, false);
});

check("akurasi buruk diminta ulang walau titik dekat", () => {
  const v = r.evaluateGeofence([point], -6.2001, 106.8, 250, 100);
  assert.equal(v.allowed, false);
  assert.equal(v.reason, "accuracy");
  assert.match(v.message, /±250 m/);
});

check("titik terdekat yang dipakai dari banyak lokasi", () => {
  const far = { nama: "Jauh", latitude: -6.3, longitude: 106.9, radiusMeters: 50 };
  const v = r.evaluateGeofence([far, point], -6.2002, 106.8, 8);
  assert.equal(v.allowed, true);
  assert.equal(v.locationName, "Kampus SSR");
});

const schedule = { entryTime: "07:00", lateTime: "08:10", checkoutTime: "17:00", workDays: [1, 2, 3, 4, 5] };
// 2026-12-23 Rabu. WIB = UTC+7.
const wib = (h, m) => new Date(Date.UTC(2026, 11, 23, h - 7, m));

check("jadwal: tepat waktu = hadir, lewat batas = telat", () => {
  assert.equal(r.evaluateSchedule(schedule, wib(7, 30)).status, "hadir");
  assert.equal(r.evaluateSchedule(schedule, wib(8, 9)).status, "hadir");
  const telat = r.evaluateSchedule(schedule, wib(8, 10));
  assert.equal(telat.allowed, true);
  assert.equal(telat.status, "telat");
});

check("jadwal: sebelum buka dan sesudah tutup ditolak", () => {
  assert.equal(r.evaluateSchedule(schedule, wib(4, 59)).allowed, false); // buka 05:00
  assert.equal(r.evaluateSchedule(schedule, wib(5, 0)).allowed, true);
  assert.equal(r.evaluateSchedule(schedule, wib(17, 0)).allowed, true);
  assert.equal(r.evaluateSchedule(schedule, wib(17, 1)).allowed, false);
});

check("jadwal: hari non-aktif ditolak (Sabtu)", () => {
  const sabtu = new Date(Date.UTC(2026, 11, 26, 0, 30)); // Sab 07:30 WIB
  const v = r.evaluateSchedule(schedule, sabtu);
  assert.equal(v.allowed, false);
  assert.match(v.message, /Sabtu/);
});

check("wibParts tanggal WIB bukan UTC", () => {
  // 2026-12-23 18:30 UTC = 2026-12-24 01:30 WIB
  const p = r.wibParts(new Date(Date.UTC(2026, 11, 23, 18, 30)));
  assert.equal(p.date, "2026-12-24");
  assert.equal(p.minutes, 90);
});

check("validateSchedule urutan jam + hari", () => {
  assert.equal(r.validateSchedule(schedule), null);
  assert.ok(r.validateSchedule({ ...schedule, lateTime: "06:00" }));
  assert.ok(r.validateSchedule({ ...schedule, checkoutTime: "08:00" }));
  assert.ok(r.validateSchedule({ ...schedule, workDays: [] }));
  assert.ok(r.validateSchedule({ ...schedule, entryTime: "7:00" }));
});

check("safeInternalPath menolak open-redirect", () => {
  assert.equal(r.safeInternalPath("/absen?t=abc"), "/absen?t=abc");
  assert.equal(r.safeInternalPath("https://evil.example/phish"), "/dashboard/siswa/absensi");
  assert.equal(r.safeInternalPath("//evil.example"), "/dashboard/siswa/absensi");
  assert.equal(r.safeInternalPath("/\\evil.example"), "/dashboard/siswa/absensi");
  assert.equal(r.safeInternalPath("javascript:alert(1)"), "/dashboard/siswa/absensi");
  assert.equal(r.safeInternalPath(undefined, "/"), "/");
});

check("extractQrToken URL absen + token mentah lama", () => {
  assert.equal(r.extractQrToken("https://pkl.politeknikssr.web.id/absen?t=tok123"), "tok123");
  assert.equal(r.extractQrToken("tok123"), "tok123");
  assert.equal(r.extractQrToken("https://example.com/tanpa-token"), null);
  assert.equal(r.extractQrToken(""), null);
  assert.equal(r.extractQrToken(null), null);
});

console.log(`\n${passed} test lulus`);
