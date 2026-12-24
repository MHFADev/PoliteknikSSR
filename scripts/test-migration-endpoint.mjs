/*
 * Unit test endpoint migrasi sekali pakai (tanpa Supabase/Neon asli):
 * token timing-safe, redaksi secret, checksum sumber vs target,
 * prepareRows drift, topoSort self-FK.
 * Jalankan: node scripts/test-migration-endpoint.mjs
 */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import assert from "node:assert";
import fs from "node:fs";

const OUT = "/tmp/pkl-migration-test";
fs.rmSync(OUT, { recursive: true, force: true });
fs.writeFileSync("/tmp/pkl-migration-tsconfig.json", JSON.stringify({
  compilerOptions: {
    target: "es2022", module: "commonjs", moduleResolution: "node",
    esModuleInterop: true, skipLibCheck: true, outDir: OUT,
    rootDir: process.cwd() + "/src",
  },
  files: [process.cwd() + "/src/lib/migration/neon-migrate.ts"],
}));
execFileSync("npx", ["tsc", "-p", "/tmp/pkl-migration-tsconfig.json"], { stdio: "inherit" });
fs.symlinkSync(process.cwd() + "/node_modules", OUT + "/node_modules", "dir");
const require = createRequire(import.meta.url);
const m = require(OUT + "/lib/migration/neon-migrate.js");

let passed = 0;
const ok = (name, fn) => { fn(); passed++; console.log("PASS", name); };

ok("token: env kosong selalu ditolak", () => {
  assert.equal(m.migrationTokenValid("apa pun", undefined), false);
  assert.equal(m.migrationTokenValid("apa pun", ""), false);
  assert.equal(m.migrationTokenValid(null, "rahasia"), false);
});
ok("token: benar lolos, salah ditolak", () => {
  assert.equal(m.migrationTokenValid("token-benar", "token-benar"), true);
  assert.equal(m.migrationTokenValid("token-salah", "token-benar"), false);
  assert.equal(m.migrationTokenValid("token-benar-sekali", "token-benar"), false);
});
ok("redact: connection string + JWT + token hilang", () => {
  const s = m.redact("gagal postgresql://user:pass@host/db eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U token=abc123");
  assert.ok(!s.includes("pass@host") && !s.includes("abc123") && !s.includes("eyJhbGci"));
});
ok("checksum: format REST vs pg sama", () => {
  const spec = m.TABLES.find((t) => t.name === "allowed_locations");
  const rest = [{ id: "a", nama: "Lab", latitude: -6.5, longitude: 106.8,
                  radius_meters: 100, created_at: "2026-12-24T01:00:00+00:00",
                  updated_at: null }];
  const pg = [{ id: "a", nama: "Lab", latitude: "-6.500000", longitude: "106.800000",
                radius_meters: 100, created_at: new Date("2026-12-24T01:00:00Z"),
                updated_at: null }];
  assert.equal(m.tableChecksum(rest, spec), m.tableChecksum(pg, spec));
});
ok("prepareRows: drift dilaporkan, transform profiles", () => {
  const spec = m.TABLES.find((t) => t.name === "profiles");
  const drift = new Set();
  const rows = m.prepareRows(
    [{ id: "u1", full_name: null, role: "siswa", kolom_baru: 1 }], spec, drift);
  assert.ok(drift.has("profiles.kolom_baru"));
  assert.equal(rows[0].full_name, "");
  assert.equal(rows[0].profile_completed, false);
  assert.deepEqual(rows[0].metadata, {});
  assert.ok(!("kolom_baru" in rows[0]));
});
ok("topoSort: induk sebelum anak, induk hilang di-null-kan", () => {
  const spec = m.TABLES.find((t) => t.name === "inv_locations");
  const warnings = [];
  const rows = m.topoSortSelfFk(
    [{ id: "anak", parent_id: "induk" }, { id: "induk", parent_id: null },
     { id: "yatim", parent_id: "hilang" }], spec, warnings);
  assert.ok(rows.findIndex((r) => r.id === "induk") < rows.findIndex((r) => r.id === "anak"));
  assert.equal(rows.find((r) => r.id === "yatim").parent_id, null);
  assert.equal(warnings.length, 1);
});
ok("TABLES: urutan FK, profiles sesudah master, inv sesudah profiles", () => {
  const names = m.TABLES.map((t) => t.name);
  assert.ok(names.indexOf("study_programs") < names.indexOf("profiles"));
  assert.ok(names.indexOf("profiles") < names.indexOf("attendance_records"));
  assert.ok(names.indexOf("inv_profiles") < names.indexOf("inv_items"));
  assert.equal(names.length, 29);
});

ok("natural-key: seed classes nama sama id beda = konflik", () => {
  const spec = m.TABLES.find((t) => t.name === "classes");
  assert.deepEqual(
    m.findNaturalKeyConflicts(spec, [{ id: "src", nama: "12" }],
      [{ id: "seed", nama: "12" }, { id: "seed10", nama: "10" }]),
    [{ targetId: "seed", sourceId: "src" }]);
  assert.equal(m.findNaturalKeyConflicts(spec,
    [{ id: "seed", nama: "12" }], [{ id: "seed", nama: "12" }]).length, 0);
});
ok("natural-key: study_programs bentrok kode saja + kategori root", () => {
  const sp = m.TABLES.find((t) => t.name === "study_programs");
  assert.equal(m.findNaturalKeyConflicts(sp,
    [{ id: "src", nama: "Baru", kode: "D4-ANM" }],
    [{ id: "seed", nama: "D4 Animation", kode: "D4-ANM" }]).length, 1);
  const cat = m.TABLES.find((t) => t.name === "inv_categories");
  assert.equal(m.findNaturalKeyConflicts(cat,
    [{ id: "src", parent_id: "p", name: "ATK" }],
    [{ id: "seed", parent_id: null, name: "ATK", deleted_at: null }])
    .length, 0);
});

console.log(`\n${passed}/9 test migrasi lolos`);
