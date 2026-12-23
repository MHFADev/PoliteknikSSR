/*
 * Unit test aturan guard murni (tanpa I/O).
 * Jalankan: node scripts/test-guard-rules.mjs
 * Mengompilasi guard-rules.ts + admin-guard-rules.ts ke /tmp lalu assert.
 */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import assert from "node:assert";

execFileSync(
  "npx",
  [
    "tsc",
    "src/lib/auth/guard-rules.ts",
    "src/lib/auth/admin-guard-rules.ts",
    "--outDir", "/tmp/pkl-guard-test",
    "--module", "commonjs",
    "--target", "es2020",
    "--skipLibCheck",
  ],
  { stdio: "inherit" }
);

const require = createRequire(import.meta.url);
const g = require("/tmp/pkl-guard-test/guard-rules.js");
const a = require("/tmp/pkl-guard-test/admin-guard-rules.js");

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log("PASS", name);
}

// Register role whitelist
check("register hanya siswa/pembimbing", () => {
  assert.equal(g.isRegisterRole("siswa"), true);
  assert.equal(g.isRegisterRole("pembimbing"), true);
  for (const r of ["admin", "owner", "root", "", null, undefined, 1]) {
    assert.equal(g.isRegisterRole(r), false, String(r));
  }
});

// authorizeCaller: approved wajib
check("belum approved ditolak walau role cocok", () => {
  assert.equal(g.authorizeCaller({ role: "admin", approved: false }, g.ADMIN_ROLES), false);
  assert.equal(g.authorizeCaller({ role: "siswa", approved: false }, ["siswa"]), false);
  assert.equal(
    g.authorizeCaller({ role: "siswa", approved: false }, ["siswa"], { allowUnapproved: true }),
    true
  );
});

check("role tidak cocok ditolak, cocok+approved lolos", () => {
  assert.equal(g.authorizeCaller({ role: "siswa", approved: true }, g.ADMIN_ROLES), false);
  assert.equal(g.authorizeCaller({ role: "owner", approved: true }, g.ADMIN_ROLES), true);
  assert.equal(g.authorizeCaller({ role: "root", approved: true }, g.STAFF_ROLES), true);
  assert.equal(g.authorizeCaller(null, g.ADMIN_ROLES), false);
  assert.equal(g.authorizeCaller({ role: "hacker", approved: true }), false);
});

// Dashboard routing
check("owner/root ke dashboard admin, bukan 404", () => {
  assert.equal(g.dashboardPathForRole("owner"), "/dashboard/admin");
  assert.equal(g.dashboardPathForRole("root"), "/dashboard/admin");
  assert.equal(g.dashboardPathForRole("pembimbing"), "/dashboard/pembimbing");
  assert.equal(g.dashboardPathForRole("siswa"), "/dashboard/siswa");
  assert.equal(g.dashboardPathForRole(undefined), "/dashboard/siswa");
});

check("siswa tidak bisa buka UI admin/pembimbing", () => {
  assert.equal(g.canOpenDashboard("siswa", "/dashboard/admin/pengguna"), false);
  assert.equal(g.canOpenDashboard("siswa", "/dashboard/pembimbing"), false);
  assert.equal(g.canOpenDashboard("siswa", "/dashboard/siswa"), true);
  assert.equal(g.canOpenDashboard("admin", "/dashboard/admin"), true);
  assert.equal(g.canOpenDashboard("owner", "/dashboard/admin/qr"), true);
  assert.equal(g.canOpenDashboard("pembimbing", "/dashboard/admin"), false);
});

// GPS
check("koordinat valid/invalid", () => {
  assert.equal(g.isValidCoordinates(-6.2, 106.8), true);
  assert.equal(g.isValidCoordinates(0, 0), false);
  assert.equal(g.isValidCoordinates(91, 0), false);
  assert.equal(g.isValidCoordinates("x", 106), false);
  assert.equal(g.isValidCoordinates(NaN, 106), false);
});

check("haversine jarak masuk akal", () => {
  const d = g.haversineMeters(-6.2, 106.8, -6.2009, 106.8); // ~100 m
  assert.ok(d > 90 && d < 110, String(d));
  assert.ok(Number.isNaN(g.haversineMeters(999, 0, 0, 0)));
});

// Admin guard lama tetap
check("admin guard: target owner hanya owner/root", () => {
  assert.ok(a.authorizeTargetAction({
    callerId: "1", callerRole: "admin", targetId: "2", targetRole: "owner",
  }));
  assert.equal(a.authorizeTargetAction({
    callerId: "1", callerRole: "owner", targetId: "2", targetRole: "owner",
  }), null);
});

check("admin guard: beri root hanya root, diri sendiri dilarang", () => {
  assert.ok(a.authorizeTargetAction({
    callerId: "1", callerRole: "owner", targetId: "2", targetRole: "siswa", newRole: "root",
  }));
  assert.ok(a.authorizeTargetAction({
    callerId: "1", callerRole: "admin", targetId: "1", targetRole: "admin", selfForbidden: true,
  }));
  assert.ok(a.authorizeTargetAction({
    callerId: "1", callerRole: "siswa", targetId: "2", targetRole: "siswa",
  }));
});

console.log(`\n${passed} test lulus`);
