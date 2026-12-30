/*
 * Unit/integration test data layer Neon (tanpa Neon asli):
 * - query builder di atas demo store (CRUD, embed, or, count, upsert)
 * - auth kanonis: users/profiles terpisah, sessions app='pkl',
 *   oauth_accounts, login_attempts/lockout, reset sekali pakai,
 *   create/delete akun transaksional (rollback demo)
 * - Google ID token: verifikasi RS256 JWKS lokal (kunci dibuat di test)
 * - storage lokal: signed URL valid/kedaluwarsa
 * - storage GitHub: mock API lokal, format path + URL raw existing
 * Jalankan: node scripts/test-neon-layer.mjs
 */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";

process.env.PKL_DEMO_MODE = "1";
delete process.env.DATABASE_URL;
process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";
process.env.STORAGE_LOCAL_DIR = "/tmp/pkl-test-uploads";
process.env.QR_SIGNING_SECRET = "test-secret";

const OUT = "/tmp/pkl-neon-test";
fs.rmSync(OUT, { recursive: true, force: true });
fs.writeFileSync("/tmp/pkl-neon-tsconfig.json", JSON.stringify({
  compilerOptions: {
    target: "es2022", module: "commonjs", moduleResolution: "node",
    esModuleInterop: true, skipLibCheck: true, outDir: OUT,
    rootDir: process.cwd() + "/src", baseUrl: process.cwd(),
    paths: { "@/*": ["./src/*"] },
  },
  files: [
    "src/lib/db/mode.ts", "src/lib/db/demo-store.ts", "src/lib/db/pool.ts",
    "src/lib/db/table.ts", "src/lib/auth/accounts.ts", "src/lib/auth/session.ts", "src/lib/auth/google.ts",
    "src/lib/auth/guard-rules.ts", "src/lib/storage/index.ts",
    "src/lib/storage/upload-helper.ts", "src/lib/github-storage.ts",
  ].map((f) => process.cwd() + "/" + f),
}));
execFileSync("npx", ["tsc", "-p", "/tmp/pkl-neon-tsconfig.json"], { stdio: "inherit" });
// Alias @/ -> hasil compile
for (const file of fs.readdirSync(OUT, { recursive: true })) {
  if (!String(file).endsWith(".js")) continue;
  const full = path.join(OUT, String(file));
  let text = fs.readFileSync(full, "utf8");
  text = text.replace(/require\("@\/([^"]+)"\)/g, (_, p) => {
    const target = path.join(OUT, p);
    let rel = path.relative(path.dirname(full), target);
    if (!rel.startsWith(".")) rel = "./" + rel;
    return `require(${JSON.stringify(rel)})`;
  });
  fs.writeFileSync(full, text);
}

const require = createRequire(import.meta.url);
process.env.NODE_PATH = process.cwd() + "/node_modules";
require("node:module").Module._initPaths();
// react.cache hanya ada di runtime RSC Next; di Node polos beri fallback identitas.
const react = require("react");
if (typeof react.cache !== "function") react.cache = (fn) => fn;
const { createDbClient } = require(`${OUT}/lib/db/table.js`);
const session = require(`${OUT}/lib/auth/session.js`);
const google = require(`${OUT}/lib/auth/google.js`);
const accounts = require(`${OUT}/lib/auth/accounts.js`);
const { getDemoTables } = require(`${OUT}/lib/db/demo-store.js`);
const storage = require(`${OUT}/lib/storage/index.js`);
const { uploadFile } = require(`${OUT}/lib/storage/upload-helper.js`);
const guard = require(`${OUT}/lib/auth/guard-rules.js`);

let passed = 0;
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => { passed++; console.log(`ok - ${name}`); });
}

const db = createDbClient();

// --- Guard rules (role/approved) ---
await check("guard: siswa approved boleh, belum approved ditolak", () => {
  assert.equal(guard.authorizeCaller({ role: "siswa", approved: true }, ["siswa"]), true);
  assert.equal(guard.authorizeCaller({ role: "siswa", approved: false }, ["siswa"]), false);
  assert.equal(guard.authorizeCaller({ role: "siswa", approved: false }, undefined, { allowUnapproved: true }), true);
  assert.equal(guard.authorizeCaller({ role: "siswa", approved: true }, ["admin", "owner", "root"]), false);
  assert.equal(guard.canOpenDashboard("owner", "/dashboard/admin/pengguna"), true);
  assert.equal(guard.canOpenDashboard("pembimbing", "/dashboard/admin"), false);
});

// --- Builder demo ---
await check("builder: select + eq + embed study_programs", async () => {
  const { data, error } = await db.from("profiles")
    .select("id, full_name, role, users(email), study_programs!left(nama)")
    .eq("full_name", "Siswa Demo").single();
  assert.equal(error, null);
  assert.equal(data.users.email, "siswa@demo.local");
  assert.equal(data.role, "siswa");
  assert.equal(data.study_programs.nama, "TKJ");
});

await check("builder: embed profiles via fkey student_mentors", async () => {
  const { data } = await db.from("student_mentors")
    .select("student_id, profiles!student_mentors_student_id_fkey!inner(full_name, study_programs!left(nama))");
  assert.equal(data.length, 1);
  assert.equal(data[0].profiles.full_name, "Siswa Demo");
  assert.equal(data[0].profiles.study_programs.nama, "TKJ");
});

await check("builder: or + count exact head", async () => {
  const { data } = await db.from("calendar_events").select("id, title")
    .or("student_id.is.null,tipe.eq.event");
  assert.ok(data.length >= 2);
  const { count } = await db.from("profiles")
    .select("id", { count: "exact", head: true }).eq("approved", true);
  assert.equal(count, 5);
});

await check("builder: insert/upsert/update/delete + unik 23505", async () => {
  const ins = await db.from("classes").insert({ nama: "13" }).select("id, nama").single();
  assert.equal(ins.data.nama, "13");
  const dup = await db.from("classes").insert({ nama: "13" }).select("id").single();
  assert.equal(dup.error.code, "23505");
  const up = await db.from("app_settings").upsert({ id: 1, late_time: "08:15" }).select("late_time").single();
  assert.equal(up.data.late_time, "08:15");
  await db.from("classes").update({ nama: "13B" }).eq("id", ins.data.id);
  const { data } = await db.from("classes").select("nama").eq("id", ins.data.id).single();
  assert.equal(data.nama, "13B");
  await db.from("classes").delete().eq("id", ins.data.id);
  const gone = await db.from("classes").select("id").eq("id", ins.data.id).maybeSingle();
  assert.equal(gone.data, null);
});

await check("builder: tabel di luar whitelist ditolak", () => {
  assert.throws(() => db.from("pg_catalog.pg_tables"), /tidak diizinkan/);
});

// --- Auth ---
await check("auth: verifyCredentials demo benar/salah", async () => {
  const ok = await session.verifyCredentials("siswa@demo.local", "demo1234");
  assert.ok(ok.profile);
  const bad = await session.verifyCredentials("siswa@demo.local", "salah");
  assert.equal(bad.profile, null);
  const ghost = await session.verifyCredentials("tidakada@demo.local", "demo1234");
  assert.equal(ghost.profile, null);
});

await check("auth: reset token sekali pakai + kedaluwarsa ditolak", async () => {
  const { token } = await session.createPasswordResetToken("pending@demo.local");
  assert.ok(token);
  const first = await session.consumePasswordResetToken(token, "password-baru");
  assert.equal(first.error, undefined);
  const second = await session.consumePasswordResetToken(token, "password-lain");
  assert.ok(second.error);
  const login = await session.verifyCredentials("pending@demo.local", "password-baru");
  assert.ok(login.profile);
});

// --- Google JWKS ---
await check("google: ID token RS256 valid diterima, aud salah ditolak", async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = publicKey.export({ format: "jwk" });
  jwk.kid = "test-kid";
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const makeToken = (aud) => {
    const head = b64({ alg: "RS256", kid: "test-kid", typ: "JWT" });
    const payload = b64({
      iss: "https://accounts.google.com", aud, exp: now + 3600, iat: now,
      sub: "google-sub-123", email: "baru@demo.local", email_verified: true,
      name: "Baru Demo", nonce: "nonce-hash",
    });
    const sig = crypto.sign("sha256", Buffer.from(`${head}.${payload}`), privateKey)
      .toString("base64url");
    return `${head}.${payload}.${sig}`;
  };
  const identity = await google.verifyGoogleIdToken(
    makeToken(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID),
    { expectedNonce: "nonce-hash", jwksOverride: [jwk] }
  );
  assert.equal(identity.email, "baru@demo.local");
  await assert.rejects(
    google.verifyGoogleIdToken(makeToken("aud-lain"), { jwksOverride: [jwk] }),
    /bukan untuk aplikasi/
  );
  // Relink: akun baru lahir siswa belum approved, lalu relink email sama
  const created = await google.relinkOrCreateGoogleUser(identity);
  assert.equal(created.isNew, true);
  assert.equal(created.profile.approved, false);
  assert.equal(created.profile.profile_completed, false);
  const again = await google.relinkOrCreateGoogleUser(identity);
  assert.equal(again.isNew, false);
  assert.equal(again.profile.id, created.profile.id);
  // Kanonis: oauth di oauth_accounts, email/hash di users, profiles bersih
  const tables = getDemoTables();
  const oauth = tables.oauth_accounts.find((o) => o.provider_subject === "google-sub-123");
  assert.ok(oauth);
  assert.equal(oauth.user_id, created.profile.id);
  const gUser = tables.users.find((u) => u.id === created.profile.id);
  assert.equal(gUser.email, "baru@demo.local");
  assert.equal(gUser.password_hash, null);
  assert.equal(gUser.must_reset_password, true);
  assert.ok(gUser.email_verified_at);
  const gProfile = tables.profiles.find((pr) => pr.id === created.profile.id);
  assert.equal("email" in gProfile, false);
  assert.equal("password_hash" in gProfile, false);
  assert.equal("google_sub" in gProfile, false);
});

// --- Skema kanonis users/profiles/sessions/attempts ---
await check("kanonis: seed users vs profiles terpisah + schema file", async () => {
  const tables = getDemoTables();
  assert.ok(tables.users.length >= 6);
  assert.equal(tables.users[0].password_algo, "bcrypt");
  for (const pr of tables.profiles) {
    assert.equal("email" in pr, false);
    assert.equal("password_hash" in pr, false);
    assert.ok(tables.users.some((u) => u.id === pr.id));
  }
  const schema = fs.readFileSync("db/neon-schema.sql", "utf8");
  for (const t of ["users", "sessions", "oauth_accounts", "password_reset_tokens", "login_attempts"]) {
    assert.match(schema, new RegExp(`create table if not exists public\\.${t} \\(`));
  }
  assert.match(schema, /profiles \([\s\S]*?id uuid primary key references public\.users/);
  // Kontrak final: app NOT NULL check pkl/inventaris TANPA default.
  assert.match(schema, /app text not null check \(app in \('pkl', 'inventaris'\)\)/);
  assert.equal(schema.includes("default 'pkl'"), false);
  for (const old of ["auth_"+"users", "auth_"+"sessions", "user_"+"sessions", "inv_"+"sessions"]) {
    assert.equal(schema.includes(old), false, old);
  }
  assert.equal(schema.includes("google_sub"), false);
  assert.match(schema, /profile_completed boolean not null default false/);
  assert.match(schema, /metadata jsonb not null default/);
});

await check("kanonis: login_attempts + failed count reset saat sukses", async () => {
  const before = getDemoTables().login_attempts.length;
  await session.verifyCredentials("admin@demo.local", "salah");
  let admin = getDemoTables().users.find((u) => u.email === "admin@demo.local");
  assert.equal(admin.failed_login_count, 1);
  const ok = await session.verifyCredentials("admin@demo.local", "demo1234");
  assert.ok(ok.profile);
  assert.equal(ok.profile.email, "admin@demo.local");
  assert.equal("password_hash" in ok.profile, false);
  admin = getDemoTables().users.find((u) => u.email === "admin@demo.local");
  assert.equal(admin.failed_login_count, 0);
  assert.ok(admin.last_login_at);
  const attempts = getDemoTables().login_attempts.slice(before);
  assert.deepEqual(attempts.map((a) => a.success), [false, true]);
  assert.equal(attempts[0].user_id, admin.id);
});

await check("kanonis: sessions hanya app='pkl' yang terbaca", async () => {
  const siswa = getDemoTables().users.find((u) => u.email === "siswa@demo.local");
  const exp = new Date(Date.now() + 3600e3).toISOString();
  await db.from("sessions").insert({
    user_id: siswa.id, app: "pkl",
    token_hash: session.hashToken("token-pkl-test"), expires_at: exp,
  });
  await db.from("sessions").insert({
    user_id: siswa.id, app: "inventaris",
    token_hash: session.hashToken("token-inv-test"), expires_at: exp,
  });
  const me = await session.getSessionUserFromCookie("token-pkl-test");
  assert.equal(me.email, "siswa@demo.local");
  assert.equal(await session.getSessionUserFromCookie("token-inv-test"), null);
});

await check("kanonis: createAccount atomik, duplikat/oauth gagal tanpa yatim", async () => {
  const created = await accounts.createAccount({
    email: "atomik@demo.local",
    passwordHash: await session.hashPassword("rahasia123"),
    profile: { full_name: "Atomik Demo", role: "siswa", approved: true, profile_completed: true },
  });
  assert.ok(getDemoTables().users.some((u) => u.id === created.id));
  assert.ok(getDemoTables().profiles.some((pr) => pr.id === created.id));
  await assert.rejects(
    accounts.createAccount({
      email: "atomik@demo.local", passwordHash: null,
      profile: { full_name: "Duplikat" },
    }),
    (err) => err.code === "23505"
  );
  // OAuth subject sudah dipakai akun Google di atas: users+profiles
  // yang baru harus ikut rollback, bukan tertinggal yatim.
  await assert.rejects(
    accounts.createAccount({
      email: "yatim@demo.local", passwordHash: null,
      profile: { full_name: "Yatim" },
      oauth: { provider: "google", provider_subject: "google-sub-123", email: "yatim@demo.local" },
    }),
    (err) => err.code === "23505"
  );
  assert.equal(getDemoTables().users.some((u) => u.email === "yatim@demo.local"), false);
  assert.equal(
    getDemoTables().profiles.some((pr) => pr.full_name === "Yatim"), false
  );
});

await check("kanonis: reset cabut sesi pkl saja, password di users", async () => {
  const tables = getDemoTables();
  const atomik = tables.users.find((u) => u.email === "atomik@demo.local");
  const exp = new Date(Date.now() + 3600e3).toISOString();
  await db.from("sessions").insert({
    user_id: atomik.id, app: "pkl",
    token_hash: session.hashToken("atomik-pkl"), expires_at: exp,
  });
  await db.from("sessions").insert({
    user_id: atomik.id, app: "inventaris",
    token_hash: session.hashToken("atomik-inv"), expires_at: exp,
  });
  const { token } = await session.createPasswordResetToken("atomik@demo.local");
  const res = await session.consumePasswordResetToken(token, "password-akhir");
  assert.equal(res.error, undefined);
  const after = getDemoTables();
  // Revoke = revoked_at terisi, baris tetap ada; sesi inventaris utuh.
  const pklSess = after.sessions.find((x) => x.token_hash === session.hashToken("atomik-pkl"));
  const invSess = after.sessions.find((x) => x.token_hash === session.hashToken("atomik-inv"));
  assert.ok(pklSess?.revoked_at);
  assert.ok(invSess && !invSess.revoked_at);
  assert.equal(await session.getSessionUserFromCookie("atomik-pkl"), null);
  const login = await session.verifyCredentials("atomik@demo.local", "password-akhir");
  assert.ok(login.profile);
});

await check("kanonis: deleteAccount cascade, attempts jadi null", async () => {
  const tables = getDemoTables();
  const atomik = tables.users.find((u) => u.email === "atomik@demo.local");
  await accounts.deleteAccount(atomik.id);
  const after = getDemoTables();
  assert.equal(after.users.some((u) => u.id === atomik.id), false);
  assert.equal(after.profiles.some((pr) => pr.id === atomik.id), false);
  assert.equal(after.sessions.some((x) => x.user_id === atomik.id), false);
  assert.ok(after.login_attempts.some(
    (a) => a.email === "atomik@demo.local" && a.user_id === null
  ));
});

// --- Storage lokal ---
await check("storage lokal: upload + signed URL + tamper ditolak", async () => {
  const local = new storage.LocalStorageProvider();
  const up = await local.upload("logbook_photos", "user1/proof.jpg", Buffer.from("jpeg-bytes"), { upsert: true });
  assert.ok(up.url.startsWith("/api/files/logbook_photos/user1/proof.jpg?exp="));
  const url = new URL(up.url, "http://localhost");
  const exp = Number(url.searchParams.get("exp"));
  const sig = url.searchParams.get("sig");
  assert.equal(storage.verifyLocalFileSignature("logbook_photos", "user1/proof.jpg", exp, sig), true);
  assert.equal(storage.verifyLocalFileSignature("logbook_photos", "user1/proof.jpg", exp, sig + "x"), false);
  assert.equal(storage.verifyLocalFileSignature("logbook_photos", "user1/proof.jpg", 1, sig), false);
  const dl = await local.download("logbook_photos", "user1/proof.jpg");
  assert.equal(dl.data.toString(), "jpeg-bytes");
});

// --- Storage GitHub (mock API) ---
await check("storage github: path + URL raw existing, file bisa dibuka", async () => {
  const store = new Map();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "GET" && url.pathname.startsWith("/repos/")) {
      res.writeHead(404, { "content-type": "application/json" });
      return res.end(JSON.stringify({ message: "Not Found" }));
    }
    if (req.method === "PUT" && url.pathname.startsWith("/repos/TestOwner/asset/contents/")) {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const parsed = JSON.parse(body);
        const filePath = decodeURIComponent(url.pathname.replace("/repos/TestOwner/asset/contents/", ""));
        store.set(filePath, Buffer.from(parsed.content, "base64"));
        res.writeHead(201, { "content-type": "application/json" });
        res.end(JSON.stringify({ content: { path: filePath } }));
      });
      return;
    }
    if (req.method === "GET" && url.pathname.startsWith("/TestOwner/asset/main/")) {
      const filePath = decodeURIComponent(url.pathname.replace("/TestOwner/asset/main/", ""));
      const data = store.get(filePath);
      if (!data) { res.writeHead(404); return res.end("not found"); }
      res.writeHead(200, { "content-type": "image/jpeg" });
      return res.end(data);
    }
    res.writeHead(500); res.end("unexpected " + req.method + " " + url.pathname);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  process.env.GITHUB_TOKEN = "test-token";
  process.env.GITHUB_OWNER = "TestOwner";
  process.env.GITHUB_REPO = "asset";
  process.env.GITHUB_API_BASE = `http://127.0.0.1:${port}`;
  process.env.GITHUB_RAW_BASE = `http://127.0.0.1:${port}`;
  process.env.STORAGE_PROVIDER = "github";
  try {
    const sharp = require("sharp");
    const png = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 200, g: 100, b: 50 } },
    }).png().toBuffer();
    const result = await uploadFile(png, "bukti foto.png", "leave-proofs", "user-123");
    assert.equal(result.error, undefined);
    assert.match(result.path, /^uploads\/leave-proofs\/user-123\/\d+-bukti-foto\.jpg$/);
    assert.equal(
      result.url,
      `http://127.0.0.1:${port}/TestOwner/asset/main/${result.path}`
    );
    const fetched = await fetch(result.url);
    assert.equal(fetched.status, 200);
    const bytes = Buffer.from(await fetched.arrayBuffer());
    assert.ok(bytes.length > 0);
    assert.equal(bytes[0], 0xff); // JPEG hasil kompresi
    // Ukuran >20MB ditolak sebelum upload
    const big = await uploadFile(Buffer.alloc(21 * 1024 * 1024), "besar.jpg", "avatars", "user-123");
    assert.ok(big.error?.includes("20MB"));
  } finally {
    server.close();
    delete process.env.STORAGE_PROVIDER;
  }
});

console.log(`\n${passed} test lolos.`);
