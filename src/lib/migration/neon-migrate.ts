/*
 * neon-migrate.ts — Migrasi SEKALI PAKAI Supabase -> Neon (server-only).
 *
 * Port dari ~/workspace/neon-migration/scripts/{lib,migrate}.mjs agar
 * migrasi bisa dijalankan server-side di Vercel Preview (env Supabase
 * lama + DATABASE_URL Neon sudah ada di sana), tanpa secret lewat chat.
 *
 * !!! WAJIB DIHAPUS SEBELUM CUTOVER PRODUKSI !!!
 * File ini + src/app/api/migrate-neon/ hanya untuk jendela migrasi.
 * Sesudah cutover terverifikasi: hapus endpoint, library ini, dan env
 * MIGRATION_TOKEN + SUPABASE_SERVICE_ROLE_KEY dari Vercel.
 *
 * Sifat: idempotent (upsert per PK; append-only insert-do-nothing),
 * password yang sudah di-reset di Neon tidak ditimpa, UUID user
 * dipertahankan, hash password Supabase TIDAK dipindah (user tanpa
 * Google wajib reset; Google relink via oauth_accounts).
 * Laporan hanya hitungan + checksum + peringatan tanpa secret/PII.
 */

import { createHash, timingSafeEqual } from "crypto";
import { Pool, type PoolClient } from "pg";

// ---------------------------------------------------------------------------
// Token endpoint: timing-safe, hash dulu agar panjang tidak bocor.
// ---------------------------------------------------------------------------
export function migrationTokenValid(
  provided: string | null,
  expected: string | undefined
): boolean {
  if (!expected || !expected.trim() || !provided) return false;
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected.trim()).digest();
  return timingSafeEqual(a, b);
}

export function redact(text: unknown): string {
  return String(text ?? "")
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "postgres://<redacted>")
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, "<jwt-redacted>")
    .replace(/(apikey|authorization|password|token|secret)(["'\s:=]+)[^\s'",}]+/gi, "$1$2<redacted>");
}

function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

// ---------------------------------------------------------------------------
// Spesifikasi tabel (sama persis neon-migration/scripts/lib.mjs TABLES):
// urutan FK aman, kolom sumber dikenal; kolom di luar daftar dilaporkan
// sebagai schema drift, tidak diam-diam dibuang.
// ---------------------------------------------------------------------------
type Row = Record<string, any>;
interface TableSpec {
  name: string;
  pk: string[];
  cols: string[];
  jsonb?: string[];
  sourceOnly?: string[];
  selfFk?: string;
  appendOnly?: boolean;
  naturalKeys?: { cols: string[]; rootOnly?: boolean }[];
  transform?: (r: Row) => Row;
}

export const TABLES: TableSpec[] = [
  { name: "study_programs", pk: ["id"],
    naturalKeys: [{ cols: ["nama"] }, { cols: ["kode"] }], cols: ["id", "nama", "kode", "created_at"] },
  { name: "classes", pk: ["id"], naturalKeys: [{ cols: ["nama"] }], cols: ["id", "nama", "created_at"] },
  { name: "allowed_locations", pk: ["id"], cols: ["id", "nama", "latitude", "longitude", "radius_meters", "created_at", "updated_at"] },
  { name: "profiles", pk: ["id"],
    cols: ["id", "full_name", "role", "identity_number", "school_name", "kelas", "periode", "jurusan_id", "avatar_url", "approved", "profile_completed", "metadata", "created_at", "updated_at"],
    jsonb: ["metadata"],
    transform: (r) => ({ ...r, full_name: r.full_name ?? "", profile_completed: r.profile_completed ?? false, metadata: r.metadata ?? {} }) },
  { name: "student_mentors", pk: ["student_id", "mentor_id"], cols: ["student_id", "mentor_id", "assigned_at"] },
  { name: "app_settings", pk: ["id"], cols: ["id", "entry_time", "late_time", "checkout_time", "work_days", "max_gps_accuracy_m", "qr_expiry_hours", "updated_by", "updated_at"], jsonb: ["work_days"] },
  { name: "mentor_settings", pk: ["mentor_id"], cols: ["mentor_id", "entry_time", "late_time", "work_days", "updated_at"], jsonb: ["work_days"] },
  { name: "attendance_sessions", pk: ["id"], cols: ["id", "session_date", "token", "expires_at", "created_by", "created_at"] },
  { name: "attendance_records", pk: ["id"], cols: ["id", "session_id", "student_id", "status", "scanned_at", "latitude", "longitude", "gps_accuracy_m", "distance_m", "location_id", "location_name", "device_info"] },
  { name: "leave_requests", pk: ["id"], cols: ["id", "student_id", "type", "reason", "start_date", "end_date", "proof_path", "proof_url", "status", "reviewed_by", "reviewed_at", "review_note", "created_at"] },
  { name: "logbook_entries", pk: ["id"], cols: ["id", "student_id", "entry_date", "content", "photo_url", "grade", "feedback", "graded_by", "graded_at", "created_at", "updated_at"] },
  { name: "calendar_events", pk: ["id"], cols: ["id", "title", "description", "event_date", "end_date", "tipe", "student_id", "created_by", "created_at"] },
  { name: "announcements", pk: ["id"], cols: ["id", "title", "content", "broadcast_to_all", "created_by", "created_at"] },
  { name: "announcement_recipients", pk: ["id"], cols: ["id", "announcement_id", "study_program_id"] },
  { name: "notifications", pk: ["id"], cols: ["id", "user_id", "title", "message", "link", "is_read", "created_at"] },
  { name: "student_documents", pk: ["id"], cols: ["id", "student_id", "admin_id", "type", "file_url", "file_name", "grade_data", "is_kept", "is_read", "created_at", "expires_at"], jsonb: ["grade_data"] },
  { name: "inv_profiles", pk: ["id"], cols: ["id", "full_name", "role", "is_active", "created_at", "updated_at"], sourceOnly: ["email"],
    transform: (r) => ({ ...r, full_name: r.full_name ?? "" }) },
  { name: "inv_locations", pk: ["id"], selfFk: "parent_id",
    naturalKeys: [{ cols: ["code"] }], cols: ["id", "parent_id", "code", "name", "notes", "deleted_at", "created_at", "updated_at"] },
  { name: "inv_categories", pk: ["id"], selfFk: "parent_id",
    naturalKeys: [{ cols: ["name"], rootOnly: true }], cols: ["id", "parent_id", "name", "default_type", "notes", "deleted_at", "created_at", "updated_at"] },
  { name: "inv_units", pk: ["id"], selfFk: "base_unit_id",
    naturalKeys: [{ cols: ["code"] }], cols: ["id", "code", "name", "base_unit_id", "conversion_factor", "created_at", "updated_at"] },
  { name: "inv_items", pk: ["id"], cols: ["id", "item_type", "code", "serial_number", "name", "category_id", "location_id", "unit_id", "condition", "status", "purchase_price", "salvage_value", "useful_life_months", "purchase_date", "warranty_end_date", "min_stock", "current_stock", "notes", "photo_urls", "deleted_at", "created_by", "created_at", "updated_at"] },
  { name: "inv_item_batches", pk: ["id"], cols: ["id", "item_id", "location_id", "batch_code", "expiry_date", "unit_cost", "qty_cached", "created_at", "updated_at"] },
  { name: "inv_stock_movements", pk: ["id"], appendOnly: true, cols: ["id", "item_id", "batch_id", "movement_type", "qty_delta", "from_location_id", "to_location_id", "ref_doc", "notes", "performed_by", "device_name", "created_at"] },
  { name: "inv_loans", pk: ["id"], cols: ["id", "item_id", "borrower_name", "borrower_contact", "borrower_unit", "checkout_at", "due_at", "checkin_at", "checkout_condition", "checkin_condition", "status", "notes", "created_by", "created_at", "updated_at"] },
  { name: "inv_maintenance_records", pk: ["id"], cols: ["id", "item_id", "schedule_date", "completed_date", "interval_months", "vendor", "cost", "description", "status", "attachment_urls", "created_by", "created_at", "updated_at"] },
  { name: "inv_opname_sessions", pk: ["id"], cols: ["id", "title", "location_id", "status", "notes", "created_by", "approved_by", "approved_at", "created_at", "updated_at"] },
  { name: "inv_opname_entries", pk: ["id"], cols: ["id", "session_id", "item_id", "expected_qty", "counted_qty", "found_location_id", "notes", "counted_by", "counted_at", "created_at", "updated_at"] },
  { name: "inv_audit_logs", pk: ["id"], appendOnly: true, cols: ["id", "user_id", "action", "entity_type", "entity_id", "before_json", "after_json", "device_name", "created_at"], jsonb: ["before_json", "after_json"] },
  { name: "inv_app_settings", pk: ["key"], cols: ["key", "value", "updated_by", "created_at", "updated_at"], jsonb: ["value"] },
];

export function topoSortSelfFk(rows: Row[], spec: TableSpec, warnings: string[]): Row[] {
  if (!spec.selfFk) return rows;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const done = new Set<any>(), out: Row[] = [], visiting = new Set<any>();
  const visit = (r: Row) => {
    if (done.has(r.id)) return;
    if (visiting.has(r.id)) {
      warnings.push(`${spec.name}: siklus ${spec.selfFk}, parent di-null-kan`);
      r[spec.selfFk!] = null;
      return;
    }
    visiting.add(r.id);
    const pid = r[spec.selfFk!];
    if (pid && byId.has(pid)) visit(byId.get(pid)!);
    else if (pid) {
      warnings.push(`${spec.name}: ${spec.selfFk} tidak ditemukan, di-null-kan`);
      r[spec.selfFk!] = null;
    }
    visiting.delete(r.id);
    done.add(r.id);
    out.push(r);
  };
  for (const r of rows) visit(r);
  return out;
}

export function normalizeValue(v: any): any {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  if (Array.isArray(v)) return v.map(normalizeValue);
  if (typeof v === "object") {
    const o: Row = {};
    for (const k of Object.keys(v).sort()) o[k] = normalizeValue(v[k]);
    return o;
  }
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (/^-?\d+\.\d+$/.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) return String(n);
  }
  return s;
}

export function tableChecksum(rows: Row[], spec: TableSpec): string {
  const pkOf = (r: Row) => spec.pk.map((c) => String(r[c] ?? "")).join("|");
  const lines = [...rows]
    .sort((a, b) => pkOf(a).localeCompare(pkOf(b)))
    .map((r) => {
      const o: Row = {};
      for (const c of [...spec.cols].sort()) o[c] = normalizeValue(r[c] ?? null);
      return JSON.stringify(o);
    });
  return sha256Hex(lines.join("\n"));
}

export function prepareRows(rows: Row[], spec: TableSpec, drift: Set<string>): Row[] {
  return rows.map((raw) => {
    for (const k of Object.keys(raw)) {
      if (!spec.cols.includes(k) && !spec.sourceOnly?.includes(k)) {
        drift.add(`${spec.name}.${k}`);
      }
    }
    const r: Row = {};
    for (const c of spec.cols) r[c] = raw[c] ?? null;
    return spec.transform ? spec.transform(r) : r;
  });
}

function buildUpsert(spec: TableSpec, rowCount: number): string {
  const cols = spec.cols;
  const placeholders: string[] = [];
  for (let i = 0; i < rowCount; i++) {
    placeholders.push(`(${cols.map((_, j) => `$${i * cols.length + j + 1}`).join(",")})`);
  }
  const conflict = spec.pk.join(", ");
  let tail: string;
  if (spec.appendOnly) {
    tail = `on conflict (${conflict}) do nothing`;
  } else {
    const sets = cols.filter((c) => !spec.pk.includes(c))
      .map((c) => `${c} = excluded.${c}`).join(", ");
    tail = sets ? `on conflict (${conflict}) do update set ${sets}`
                : `on conflict (${conflict}) do nothing`;
  }
  return `insert into public.${spec.name} (${cols.join(", ")}) values ${placeholders.join(", ")} ${tail}`;
}

function rowValues(spec: TableSpec, row: Row): any[] {
  return spec.cols.map((c) => {
    const v = row[c] ?? null;
    if (v !== null && spec.jsonb?.includes(c)) return JSON.stringify(v);
    return v;
  });
}


// Konflik natural-key seed vs data asli (port lib.mjs): seed master
// classes/study_programs/inv_* id acak, data Supabase nama/kode/code sama
// id beda -> upsert per-PK meledak di unique non-PK (classes_nama_key).
// Dalam transaksi impor: quarantine rename seed bentrok, upsert sumber
// id asli, remap FK seed->sumber, hapus seed. Idempotent.
export interface NaturalKeyConflict { targetId: any; sourceId: any }
export function findNaturalKeyConflicts(
  spec: TableSpec, sourceRows: Row[], targetRows: Row[]
): NaturalKeyConflict[] {
  if (!spec.naturalKeys?.length) return [];
  const pk = spec.pk[0];
  const byTarget = new Map<string, NaturalKeyConflict>();
  for (const src of sourceRows) {
    for (const tgt of targetRows) {
      if (String(tgt[pk]) === String(src[pk])) continue;
      const hit = spec.naturalKeys.some((key) => {
        if (key.rootOnly &&
            (src.parent_id != null || tgt.parent_id != null ||
             tgt.deleted_at != null)) return false;
        return key.cols.every((c) =>
          src[c] != null && tgt[c] != null &&
          String(src[c]) === String(tgt[c]));
      });
      if (!hit) continue;
      const prev = byTarget.get(String(tgt[pk]));
      if (prev && String(prev.sourceId) !== String(src[pk])) {
        throw new Error(
          `${spec.name}: baris target ${tgt[pk]} bentrok natural-key ` +
          `dengan dua baris sumber (${prev.sourceId} dan ${src[pk]}), ` +
          `rekonsiliasi manual`);
      }
      byTarget.set(String(tgt[pk]),
                   { targetId: tgt[pk], sourceId: src[pk] });
    }
  }
  return [...byTarget.values()];
}

async function quarantineNaturalKeyConflicts(
  client: PoolClient, spec: TableSpec, sourceRows: Row[],
  warnings: string[]
): Promise<NaturalKeyConflict[]> {
  if (!spec.naturalKeys?.length || sourceRows.length === 0) return [];
  const pk = spec.pk[0];
  const keyCols = [...new Set(spec.naturalKeys.flatMap((k) => k.cols))];
  const extra = spec.cols.includes("parent_id") ? ", parent_id" : "";
  const extra2 = spec.cols.includes("deleted_at") ? ", deleted_at" : "";
  const target = await client.query(
    `select ${pk}, ${keyCols.join(", ")}${extra}${extra2} ` +
    `from public.${spec.name}`);
  const conflicts = findNaturalKeyConflicts(spec, sourceRows, target.rows);
  for (const c of conflicts) {
    const sets = keyCols.map((col, i) => `${col} = $${i + 2}`).join(", ");
    await client.query(
      `update public.${spec.name} set ${sets} where ${pk} = $1`,
      [c.targetId, ...keyCols.map(() => `__seed_migrasi__${c.targetId}`)]);
  }
  if (conflicts.length) {
    warnings.push(
      `${spec.name}: ${conflicts.length} baris seed bentrok natural-key ` +
      `diganti baris sumber (id sumber dipertahankan, FK di-remap)`);
  }
  return conflicts;
}

async function finishNaturalKeyConflicts(
  client: PoolClient, spec: TableSpec, conflicts: NaturalKeyConflict[]
): Promise<void> {
  if (!conflicts.length) return;
  const pk = spec.pk[0];
  const refs = await client.query(
    `select format('%I.%I', n.nspname, rel.relname) as tbl, a.attname as col
       from pg_constraint con
       join pg_class rel on rel.oid = con.conrelid
       join pg_namespace n on n.oid = rel.relnamespace
       join pg_attribute a
         on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
      where con.contype = 'f'
        and con.confrelid = $1::regclass`,
    [`public.${spec.name}`]);
  for (const c of conflicts) {
    for (const r of refs.rows) {
      await client.query(
        `update ${r.tbl} set ${r.col} = $1 where ${r.col} = $2`,
        [c.sourceId, c.targetId]);
    }
    await client.query(
      `delete from public.${spec.name} where ${pk} = $1`, [c.targetId]);
  }
}

// ---------------------------------------------------------------------------
// Sumber Supabase REST + Auth Admin (service-role dari env Vercel existing).
// ---------------------------------------------------------------------------
class SupabaseSource {
  private url: string;
  private key: string;
  constructor() {
    const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url) throw new Error("SUPABASE_URL/NEXT_PUBLIC_SUPABASE_URL belum diset di env server");
    if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY belum diset di env server");
    this.url = url.replace(/\/+$/, "");
    this.key = key;
  }
  private headers(extra: Record<string, string> = {}) {
    return { apikey: this.key, Authorization: `Bearer ${this.key}`, ...extra };
  }
  async fetchTable(name: string): Promise<Row[]> {
    const pageSize = 1000, rows: Row[] = [];
    for (let offset = 0; ; offset += pageSize) {
      const res = await fetch(`${this.url}/rest/v1/${name}?select=*`, {
        headers: this.headers({ Range: `${offset}-${offset + pageSize - 1}`, "Range-Unit": "items" }),
        cache: "no-store",
      });
      if (res.status === 404 || res.status === 406) {
        throw Object.assign(
          new Error(`tabel ${name} tidak ditemukan di Supabase (${res.status})`),
          { code: "TABLE_MISSING" });
      }
      if (!res.ok) throw new Error(`GET ${name} gagal ${res.status}: ${redact(await res.text()).slice(0, 300)}`);
      const batch = (await res.json()) as Row[];
      rows.push(...batch);
      if (batch.length < pageSize) break;
    }
    return rows;
  }
  async fetchAuthUsers(): Promise<Row[]> {
    const users: Row[] = [];
    for (let page = 1; ; page++) {
      const res = await fetch(`${this.url}/auth/v1/admin/users?page=${page}&per_page=1000`, {
        headers: this.headers(), cache: "no-store",
      });
      if (!res.ok) throw new Error(`GET auth users gagal ${res.status}: ${redact(await res.text()).slice(0, 300)}`);
      const body = await res.json();
      const batch = body.users ?? [];
      users.push(...batch);
      if (batch.length < 1000) break;
    }
    return users;
  }
}

function googleIdentity(user: Row): { sub: string; email: string | null } | null {
  for (const ident of user.identities ?? []) {
    if (ident.provider === "google") {
      const sub = ident.identity_data?.sub ?? ident.provider_id;
      if (sub) return { sub: String(sub), email: ident.identity_data?.email ?? user.email ?? null };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Runner utama. dryRun=true: ekspor + hitung/checksum saja, Neon tidak
// disentuh. Selain itu: impor idempotent + verifikasi target per tabel.
// ---------------------------------------------------------------------------
export interface MigrationReport {
  started_at: string;
  finished_at?: string;
  dry_run: boolean;
  auth: { users: number; google_linked: number; must_reset: number; skipped_no_email: number };
  tables: Record<string, {
    source_count?: number; source_checksum?: string;
    target_count?: number; target_checksum?: string; match?: boolean;
    missing_in_source?: boolean;
  }>;
  warnings: string[];
  drift_columns: string[];
}

export async function runMigration(opts: { dryRun: boolean }): Promise<MigrationReport> {
  const report: MigrationReport = {
    started_at: new Date().toISOString(),
    dry_run: opts.dryRun,
    auth: { users: 0, google_linked: 0, must_reset: 0, skipped_no_email: 0 },
    tables: {}, warnings: [], drift_columns: [],
  };
  const src = new SupabaseSource();

  let pool: Pool | null = null;
  let client: PoolClient | null = null;
  if (!opts.dryRun) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL belum diset di env server");
    pool = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 15_000 });
    client = await pool.connect();
  }
  const inTxn = async (fn: () => Promise<void>) => {
    await client!.query("begin");
    try {
      await client!.query(`select set_config('app.migration_mode','on',true)`);
      await fn();
      await client!.query("commit");
    } catch (e) {
      await client!.query("rollback").catch(() => {});
      throw e;
    }
  };

  try {
    // 1) Auth users + Google relink
    const users = await src.fetchAuthUsers();
    const rows: Row[] = [], oauth: Row[] = [];
    for (const u of users) {
      const email = String(u.email ?? "").trim().toLowerCase();
      if (!email.includes("@")) { report.auth.skipped_no_email++; continue; }
      const g = googleIdentity(u);
      rows.push({ id: u.id, email, email_verified_at: u.email_confirmed_at ?? null,
                  created_at: u.created_at ?? new Date().toISOString(),
                  must_reset_password: !g });
      if (g) oauth.push({ user_id: u.id, sub: g.sub, email: g.email });
    }
    report.auth.users = rows.length;
    report.auth.google_linked = oauth.length;
    report.auth.must_reset = rows.filter((r) => r.must_reset_password).length;
    report.tables.users = { source_count: rows.length };
    report.tables.oauth_accounts = { source_count: oauth.length };

    if (!opts.dryRun) {
      await inTxn(async () => {
        for (const r of rows) {
          await client!.query(
            `insert into public.users
               (id, email, password_hash, password_algo, must_reset_password,
                email_verified_at, legacy_supabase_user_id, created_at)
             values ($1,$2,null,null,$3,$4,$1,$5)
             on conflict (id) do update set
               email = excluded.email,
               email_verified_at = coalesce(public.users.email_verified_at, excluded.email_verified_at),
               legacy_supabase_user_id = excluded.legacy_supabase_user_id`,
            [r.id, r.email, r.must_reset_password, r.email_verified_at, r.created_at]);
        }
        for (const o of oauth) {
          await client!.query(
            `insert into public.oauth_accounts (user_id, provider, provider_subject, email)
             values ($1,'google',$2,$3)
             on conflict (provider, provider_subject) do update set
               user_id = excluded.user_id, email = excluded.email`,
            [o.user_id, o.sub, o.email]);
        }
      });
    }

    // 2) Tabel data + verifikasi target
    const drift = new Set<string>();
    for (const spec of TABLES) {
      let raw: Row[];
      try {
        raw = await src.fetchTable(spec.name);
      } catch (e: any) {
        if (e?.code === "TABLE_MISSING") {
          report.warnings.push(e.message);
          report.tables[spec.name] = { missing_in_source: true };
          continue;
        }
        throw e;
      }
      const warnings: string[] = [];
      const prepared = topoSortSelfFk(prepareRows(raw, spec, drift), spec, warnings);
      report.warnings.push(...warnings);
      const checksum = tableChecksum(prepared, spec);
      report.tables[spec.name] = { source_count: prepared.length, source_checksum: checksum };

      if (opts.dryRun) continue;
      if (prepared.length > 0) {
        await inTxn(async () => {
          const conflicts = await quarantineNaturalKeyConflicts(
            client!, spec, prepared, report.warnings);
          const BATCH = 200;
          for (let i = 0; i < prepared.length; i += BATCH) {
            const chunk = prepared.slice(i, i + BATCH);
            await client!.query(buildUpsert(spec, chunk.length),
                                chunk.flatMap((r) => rowValues(spec, r)));
          }
          await finishNaturalKeyConflicts(client!, spec, conflicts);
        });
      }
      const target = await client!.query(
        `select ${spec.cols.join(", ")} from public.${spec.name}`);
      const targetChecksum = tableChecksum(target.rows, spec);
      report.tables[spec.name].target_count = target.rows.length;
      report.tables[spec.name].target_checksum = targetChecksum;
      report.tables[spec.name].match =
        target.rows.length === prepared.length && targetChecksum === checksum;
      if (!report.tables[spec.name].match) {
        report.warnings.push(
          `${spec.name}: target (${target.rows.length}) != sumber (${prepared.length}) ` +
          `atau checksum beda — cek baris ekstra/transform sebelum cutover`);
      }
    }
    report.drift_columns = [...drift].sort();
    if (drift.size) {
      report.warnings.push(
        `schema drift, kolom sumber tidak dipindah: ${report.drift_columns.join(", ")}`);
    }
  } finally {
    if (client) client.release();
    if (pool) await pool.end().catch(() => {});
  }
  report.finished_at = new Date().toISOString();
  return report;
}
