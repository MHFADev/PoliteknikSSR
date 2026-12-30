/*
 * table.ts — Query builder server-only di atas Neon Postgres (pg)
 *            + eksekutor in-memory untuk mode demo.
 * ================================================================
 * Kenapa builder, bukan SQL mentah di semua tempat?
 * Aplikasi lama memakai PostgREST (Supabase) di ~190 titik. Builder ini
 * mempertahankan bentuk query yang sama (from/select/eq/order/single…)
 * supaya migrasi tidak mengubah logika fitur, TETAPI:
 *   - hanya jalan di server (DATABASE_URL tidak pernah ke client),
 *   - tabel & kolom di-whitelist (identifier divalidasi, nilai selalu
 *     parameter $n — tidak ada interpolasi nilai),
 *   - otorisasi TIDAK di sini: pemanggil wajib guard (requireCaller /
 *     requireAdmin / layout role) seperti sebelumnya. RLS Supabase
 *     digantikan guard server itu; builder ini setara service-role.
 * Repository domain (lib/repositories/postgresql) tetap jalur utama
 * untuk fitur inti; builder dipakai action/page yang sebelumnya
 * query langsung.
 *
 * Embed yang didukung (FK map di bawah):
 *   study_programs(nama), study_programs!left(nama),
 *   profiles!student_mentors_student_id_fkey!inner(..., study_programs!left(nama))
 */

import { getDbMode, SETUP_MESSAGE } from "./mode";
import { getPool } from "./pool";
import { getDemoTables, type DemoRow } from "./demo-store";

export interface DbError {
  message: string;
  code?: string;
}
export interface DbResult<T = any[]> {
  data: T;
  error: DbError | null;
  count?: number | null;
}

const TABLES = new Set([
  // Kanonis bersama: users/sessions/oauth_accounts/login_attempts +
  // password_reset_tokens (FK users), profiles PKL (id FK users).
  "users", "profiles", "sessions", "oauth_accounts", "login_attempts",
  "password_reset_tokens", "student_mentors",
  "mentor_settings", "app_settings", "allowed_locations",
  "attendance_sessions", "attendance_records", "leave_requests",
  "logbook_entries", "calendar_events", "announcements",
  "announcement_recipients", "notifications", "student_documents", "student_uploads",
  "study_programs", "classes",
]);

const IDENT = /^[a-z_][a-z0-9_]*$/;

/** FK: tabel -> kolom -> tabel tujuan (untuk embed). */
const FK: Record<string, Record<string, string>> = {
  profiles: { id: "users", jurusan_id: "study_programs" },
  student_mentors: { student_id: "profiles", mentor_id: "profiles" },
  mentor_settings: { mentor_id: "profiles" },
  app_settings: { updated_by: "profiles" },
  attendance_sessions: { created_by: "profiles" },
  attendance_records: { session_id: "attendance_sessions", student_id: "profiles", location_id: "allowed_locations" },
  leave_requests: { student_id: "profiles", reviewed_by: "profiles" },
  logbook_entries: { student_id: "profiles", graded_by: "profiles" },
  calendar_events: { student_id: "profiles", created_by: "profiles" },
  announcements: { created_by: "profiles" },
  announcement_recipients: { announcement_id: "announcements", study_program_id: "study_programs" },
  notifications: { user_id: "profiles" },
  student_documents: { student_id: "profiles", admin_id: "profiles" },
  student_uploads: { student_id: "profiles" },
  sessions: { user_id: "users" },
  oauth_accounts: { user_id: "users" },
  login_attempts: { user_id: "users" },
  password_reset_tokens: { user_id: "users", created_by: "users" },
};

/** Kolom unik untuk upsert default (selain PK id). */
const UNIQUE_KEYS: Record<string, string[][]> = {
  users: [["id"], ["email"]],
  profiles: [["id"]],
  sessions: [["id"], ["token_hash"]],
  oauth_accounts: [["id"], ["provider", "provider_subject"], ["user_id", "provider"]],
  password_reset_tokens: [["id"], ["token_hash"]],
  login_attempts: [["id"]],
  app_settings: [["id"]],
  attendance_sessions: [["id"], ["session_date"], ["token"]],
  attendance_records: [["id"], ["session_id", "student_id"]],
  logbook_entries: [["id"], ["student_id", "entry_date"]],
  student_mentors: [["student_id", "mentor_id"]],
  mentor_settings: [["mentor_id"]],
  announcement_recipients: [["id"], ["announcement_id", "study_program_id"]],
  study_programs: [["id"], ["nama"], ["kode"]],
  classes: [["id"], ["nama"]],
};

type Filter =
  | { kind: "cmp"; col: string; op: string; value: any }
  | { kind: "in"; col: string; values: any[] }
  | { kind: "is"; col: string; value: any; negate: boolean }
  | { kind: "or"; parts: { col: string; op: string; value: any }[] };

interface Embed {
  name: string;          // tabel tujuan, mis. "profiles"
  alias?: string;        // kunci hasil bila beda, mis. "student"
  fkColumn: string;      // kolom FK di tabel induk
  inner: boolean;
  columns: SelectItem[];
}
type SelectItem = { col: string } | { embed: Embed };

function parseSelectList(input: string): SelectItem[] {
  const items: SelectItem[] = [];
  let depth = 0;
  let cur = "";
  const parts: string[] = [];
  for (const ch of input) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur);

  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;
    const paren = part.indexOf("(");
    if (paren === -1) {
      if (part !== "*" && !IDENT.test(part)) throw new Error(`Kolom tidak valid: ${part}`);
      items.push({ col: part });
      continue;
    }
    // embed: nama[!fkey][!inner|!left](kolom,...)
    const head = part.slice(0, paren);
    const innerCols = part.slice(paren + 1, part.lastIndexOf(")"));
    const segs = head.split("!");
    let name = segs[0].trim();
    let alias: string | undefined;
    if (name.includes(":")) {
      const [a, n] = name.split(":");
      alias = a.trim();
      name = n.trim();
      if (!IDENT.test(alias)) throw new Error(`Alias embed tidak valid: ${alias}`);
    }
    if (!TABLES.has(name)) throw new Error(`Embed tidak valid: ${name}`);
    let fkHint: string | null = null;
    let inner = false;
    for (const seg of segs.slice(1)) {
      const s = seg.trim();
      if (s === "inner") inner = true;
      else if (s === "left") inner = false;
      else fkHint = s; // mis. student_mentors_student_id_fkey
    }
    items.push({
      embed: { name, alias, fkColumn: fkHint ?? "", inner, columns: parseSelectList(innerCols) },
    });
  }
  return items;
}

function resolveEmbedFk(table: string, embed: Embed): string {
  const fks = FK[table] ?? {};
  if (embed.fkColumn) {
    // hint "student_mentors_student_id_fkey" -> kolom "student_id"
    const m = embed.fkColumn.match(new RegExp(`^${table}_(.+)_fkey$`));
    const col = m ? m[1] : embed.fkColumn;
    if (fks[col] === embed.name) return col;
    throw new Error(`Embed FK tidak dikenal: ${table}.${embed.fkColumn}`);
  }
  const candidates = Object.entries(fks).filter(([, target]) => target === embed.name);
  if (candidates.length !== 1) {
    throw new Error(`Embed ambigu/tidak dikenal: ${table} -> ${embed.name}`);
  }
  return candidates[0][0];
}

function parseOr(expr: string): { col: string; op: string; value: any }[] {
  // Format PostgREST: "student_id.eq.<uuid>,student_id.is.null"
  return expr.split(",").map((part) => {
    const [col, op, ...rest] = part.split(".");
    const raw = rest.join(".");
    if (!IDENT.test(col)) throw new Error(`Kolom or() tidak valid: ${col}`);
    let value: any = raw;
    if (op === "is" && raw === "null") value = null;
    else if (raw === "true") value = true;
    else if (raw === "false") value = false;
    return { col, op, value };
  });
}

const CMP_SQL: Record<string, string> = {
  eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=", ilike: "ILIKE", like: "LIKE",
};

function cmpJs(op: string, a: any, b: any): boolean {
  if (op === "is") return b === null ? a == null : a === b;
  if (a == null || b == null) return false;
  const av = a instanceof Date ? a.toISOString() : a;
  const bv = b instanceof Date ? b.toISOString() : b;
  switch (op) {
    case "eq": return String(av) === String(bv);
    case "neq": return String(av) !== String(bv);
    case "gt": return av > bv;
    case "gte": return av >= bv;
    case "lt": return av < bv;
    case "lte": return av <= bv;
    case "ilike": case "like": {
      const pat = String(bv).replace(/[%_]/g, (c) => (c === "%" ? ".*" : "."));
      return new RegExp(`^${pat}$`, op === "ilike" ? "i" : "").test(String(av));
    }
    default: return false;
  }
}

export class TableQuery implements PromiseLike<DbResult> {
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private selectItems: SelectItem[] | null = null; // null = *
  private countExact = false;
  private headOnly = false;
  private filters: Filter[] = [];
  private orders: { col: string; ascending: boolean }[] = [];
  private limitN: number | null = null;
  private rangeFrom: number | null = null;
  private rangeTo: number | null = null;
  private singleMode: "none" | "single" | "maybe" = "none";
  private payload: any = null;
  private onConflict: string | null = null;
  private returning: SelectItem[] | null = null;
  private returningSet = false;

  constructor(private table: string) {
    if (!TABLES.has(table)) throw new Error(`Tabel tidak diizinkan: ${table}`);
  }

  select(cols = "*", opts?: { count?: string; head?: boolean }): this {
    const items = cols.trim() === "*" ? null : parseSelectList(cols);
    if (this.op === "select") {
      this.selectItems = items;
      if (opts?.count === "exact") this.countExact = true;
      if (opts?.head) this.headOnly = true;
    } else {
      this.returning = items;
      this.returningSet = true;
    }
    return this;
  }
  insert(rows: any): this { this.op = "insert"; this.payload = rows; return this; }
  update(patch: any): this { this.op = "update"; this.payload = patch; return this; }
  upsert(rows: any, opts?: { onConflict?: string }): this {
    this.op = "upsert"; this.payload = rows; this.onConflict = opts?.onConflict ?? null;
    return this;
  }
  delete(): this { this.op = "delete"; return this; }

  private cmp(col: string, op: string, value: any): this {
    if (!IDENT.test(col)) throw new Error(`Kolom tidak valid: ${col}`);
    this.filters.push({ kind: "cmp", col, op, value });
    return this;
  }
  eq(col: string, v: any) { return this.cmp(col, "eq", v); }
  neq(col: string, v: any) { return this.cmp(col, "neq", v); }
  gt(col: string, v: any) { return this.cmp(col, "gt", v); }
  gte(col: string, v: any) { return this.cmp(col, "gte", v); }
  lt(col: string, v: any) { return this.cmp(col, "lt", v); }
  lte(col: string, v: any) { return this.cmp(col, "lte", v); }
  ilike(col: string, v: any) { return this.cmp(col, "ilike", v); }
  like(col: string, v: any) { return this.cmp(col, "like", v); }
  in(col: string, values: any[]): this {
    if (!IDENT.test(col)) throw new Error(`Kolom tidak valid: ${col}`);
    this.filters.push({ kind: "in", col, values: values ?? [] });
    return this;
  }
  is(col: string, v: any): this {
    if (!IDENT.test(col)) throw new Error(`Kolom tidak valid: ${col}`);
    this.filters.push({ kind: "is", col, value: v, negate: false });
    return this;
  }
  not(col: string, op: string, v: any): this {
    if (!IDENT.test(col)) throw new Error(`Kolom tidak valid: ${col}`);
    if (op === "is") this.filters.push({ kind: "is", col, value: v, negate: true });
    else this.filters.push({ kind: "cmp", col, op: op === "eq" ? "neq" : op, value: v });
    return this;
  }
  or(expr: string): this {
    this.filters.push({ kind: "or", parts: parseOr(expr) });
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }): this {
    if (!IDENT.test(col)) throw new Error(`Kolom order tidak valid: ${col}`);
    this.orders.push({ col, ascending: opts?.ascending !== false });
    return this;
  }
  limit(n: number): this { this.limitN = n; return this; }
  range(from: number, to: number): this {
    this.rangeFrom = from; this.rangeTo = to; return this;
  }
  single(): PromiseLike<DbResult<any>> { this.singleMode = "single"; return this; }
  maybeSingle(): PromiseLike<DbResult<any>> { this.singleMode = "maybe"; return this; }

  then<TResult1 = DbResult, TResult2 = never>(
    onfulfilled?: ((value: DbResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  // ---------------------------------------------------------------
  private shapeRows(rows: DemoRow[], items: SelectItem[] | null, lookup: (t: string, id: any) => DemoRow | null): any[] {
    if (!items) return rows.map((r) => ({ ...r }));
    const out: any[] = [];
    for (const row of rows) {
      const shaped: any = {};
      let drop = false;
      for (const item of items) {
        if ("col" in item) {
          if (item.col === "*") Object.assign(shaped, row);
          else shaped[item.col] = row[item.col] ?? null;
        } else {
          const fkCol = resolveEmbedFk(this.table, item.embed);
          const target = row[fkCol] != null ? lookup(item.embed.name, row[fkCol]) : null;
          if (!target && item.embed.inner) { drop = true; break; }
          shaped[item.embed.alias ?? item.embed.name] = target
            ? shapeEmbedded(item.embed.name, target, item.embed.columns, lookup)
            : null;
        }
      }
      if (!drop) out.push(shaped);
    }
    return out;
  }

  private async execute(): Promise<DbResult> {
    try {
      const mode = getDbMode();
      if (mode === "setup") {
        return { data: (this.singleMode !== "none" ? null : []) as any, error: { message: SETUP_MESSAGE, code: "SETUP" }, count: null };
      }
      const rows = mode === "demo" ? this.executeDemo() : await this.executePg();
      return this.finalize(rows);
    } catch (err: any) {
      return {
        data: (this.singleMode !== "none" ? null : []) as any,
        error: { message: err?.message || "Query gagal", code: err?.code },
        count: null,
      };
    }
  }

  private finalize(rows: { data: any[]; count: number | null }): DbResult {
    if (this.headOnly) return { data: null as any, error: null, count: rows.count };
    if (this.singleMode === "single") {
      if (rows.data.length !== 1) {
        return { data: null as any, error: { message: rows.data.length === 0 ? "Data tidak ditemukan" : "Lebih dari satu baris", code: "PGRST116" }, count: rows.count };
      }
      return { data: rows.data[0], error: null, count: rows.count };
    }
    if (this.singleMode === "maybe") {
      return { data: rows.data[0] ?? null, error: null, count: rows.count };
    }
    return { data: rows.data, error: null, count: rows.count };
  }

  // ---------------------------------------------------------------
  // Eksekutor demo (in-memory)
  // ---------------------------------------------------------------
  private matchDemo(row: DemoRow): boolean {
    for (const f of this.filters) {
      if (f.kind === "cmp" && !cmpJs(f.op, row[f.col], f.value)) return false;
      if (f.kind === "in" && !f.values.some((v) => String(row[f.col]) === String(v))) return false;
      if (f.kind === "is") {
        const eq = f.value === null ? row[f.col] == null : row[f.col] === f.value;
        if (f.negate ? eq : !eq) return false;
      }
      if (f.kind === "or" && !f.parts.some((p) => cmpJs(p.op, row[p.col], p.value))) return false;
    }
    return true;
  }

  private executeDemo(): { data: any[]; count: number | null } {
    const tables = getDemoTables();
    const rows = tables[this.table] ?? (tables[this.table] = []);
    const lookup = (t: string, id: any) =>
      (tables[t] ?? []).find((r) => String(r.id) === String(id)) ?? null;
    const stamp = (r: DemoRow) => {
      const out = { ...r };
      if (!out.id && this.table !== "app_settings" && this.table !== "student_mentors" && this.table !== "mentor_settings") {
        out.id = crypto.randomUUID();
      }
      if ("created_at" in out === false && this.table !== "student_mentors") out.created_at = new Date().toISOString();
      if (["users", "profiles", "logbook_entries", "allowed_locations", "mentor_settings", "app_settings"].includes(this.table)) {
        out.updated_at = new Date().toISOString();
      }
      return out;
    };

    if (this.op === "select") {
      let matched = rows.filter((r) => this.matchDemo(r));
      const count = this.countExact ? matched.length : null;
      matched = sortRows(matched, this.orders);
      matched = sliceRows(matched, this.rangeFrom, this.rangeTo, this.limitN);
      return { data: this.shapeRows(matched, this.selectItems, lookup), count };
    }
    if (this.op === "insert" || this.op === "upsert") {
      const input = Array.isArray(this.payload) ? this.payload : [this.payload];
      const result: DemoRow[] = [];
      for (const raw of input) {
        const row = stamp({ ...raw });
        const conflictCols: string[] | null = this.op === "upsert" ? this.conflictColumns(row) : null;
        const existingIdx = conflictCols
          ? rows.findIndex((r) => conflictCols.every((c) => String(r[c]) === String(row[c])))
          : -1;
        if (existingIdx >= 0) {
          rows[existingIdx] = { ...rows[existingIdx], ...row };
          result.push(rows[existingIdx]);
        } else {
          // Cek unik sederhana agar error demo mirip Postgres 23505
          for (const cols of UNIQUE_KEYS[this.table] ?? []) {
            if (cols.every((c) => row[c] != null) &&
                rows.some((r) => cols.every((c) => String(r[c]) === String(row[c])))) {
              throw Object.assign(new Error(`duplicate key value violates unique constraint (${cols.join(",")})`), { code: "23505" });
            }
          }
          rows.push(row);
          result.push(row);
        }
      }
      return { data: this.returningSet ? this.shapeRows(result, this.returning, lookup) : [], count: null };
    }
    if (this.op === "update") {
      const result: DemoRow[] = [];
      for (const row of rows) {
        if (this.matchDemo(row)) {
          Object.assign(row, this.payload);
          if ("updated_at" in row) row.updated_at = new Date().toISOString();
          result.push(row);
        }
      }
      return { data: this.returningSet ? this.shapeRows(result, this.returning, lookup) : [], count: null };
    }
    // delete (+ cascade demo meniru FK schema: users -> profiles/
    // sessions/oauth/reset; profiles -> relasi PKL cascade)
    const kept = rows.filter((r) => !this.matchDemo(r));
    const removed = rows.filter((r) => this.matchDemo(r));
    tables[this.table] = kept;
    cascadeDemoDelete(tables, this.table, removed);
    return { data: this.returningSet ? this.shapeRows(removed, this.returning, lookup) : [], count: null };
  }

  private conflictColumns(row: DemoRow): string[] | null {
    if (this.onConflict) return this.onConflict.split(",").map((s) => s.trim());
    for (const cols of UNIQUE_KEYS[this.table] ?? []) {
      if (cols.every((c) => row[c] != null)) return cols;
    }
    return null;
  }

  // ---------------------------------------------------------------
  // Eksekutor Postgres (Neon)
  // ---------------------------------------------------------------
  private whereSql(params: any[]): string {
    const clauses: string[] = [];
    const push = (v: any) => { params.push(v); return `$${params.length}`; };
    const one = (col: string, op: string, value: any): string => {
      if (op === "is") return value === null ? `"${col}" IS NULL` : `"${col}" IS ${value ? "TRUE" : "FALSE"}`;
      if (op === "ilike" && typeof value === "string" && !value.includes("%")) {
        // ilike tanpa wildcard = sama persis tak peduli kapital (cek duplikat nama)
        return `"${col}" ILIKE ${push(value)}`;
      }
      return `"${col}" ${CMP_SQL[op]} ${push(value)}`;
    };
    for (const f of this.filters) {
      if (f.kind === "cmp") clauses.push(one(f.col, f.op, f.value));
      else if (f.kind === "in") {
        clauses.push(f.values.length ? `"${f.col}" IN (${f.values.map(push).join(",")})` : "FALSE");
      } else if (f.kind === "is") {
        const base = f.value === null ? `"${f.col}" IS NULL` : `"${f.col}" IS ${f.value ? "TRUE" : "FALSE"}`;
        clauses.push(f.negate ? `NOT (${base})` : base);
      } else if (f.kind === "or") {
        clauses.push(`(${f.parts.map((p) => one(p.col, p.op, p.value)).join(" OR ")})`);
      }
    }
    return clauses.length ? ` WHERE ${clauses.join(" AND ")}` : "";
  }

  private async executePg(): Promise<{ data: any[]; count: number | null }> {
    const pool = getPool();
    const params: any[] = [];

    if (this.op === "select") {
      const where = this.whereSql(params);
      let count: number | null = null;
      if (this.countExact) {
        const c = await pool.query(`SELECT COUNT(*)::int AS n FROM "${this.table}"${where}`, params);
        count = c.rows[0].n;
        if (this.headOnly) return { data: [], count };
      }
      const order = this.orders.length
        ? ` ORDER BY ${this.orders.map((o) => `"${o.col}" ${o.ascending ? "ASC" : "DESC"} NULLS LAST`).join(", ")}`
        : "";
      let limitSql = "";
      if (this.rangeFrom != null && this.rangeTo != null) {
        limitSql = ` LIMIT ${this.rangeTo - this.rangeFrom + 1} OFFSET ${this.rangeFrom}`;
      } else if (this.limitN != null) {
        limitSql = ` LIMIT ${this.limitN}`;
      }
      const res = await pool.query(`SELECT * FROM "${this.table}"${where}${order}${limitSql}`, params);
      const shaped = await this.shapePg(res.rows, this.selectItems);
      return { data: shaped, count };
    }

    if (this.op === "insert" || this.op === "upsert") {
      const input = Array.isArray(this.payload) ? this.payload : [this.payload];
      if (input.length === 0) return { data: [], count: null };
      const cols = [...new Set(input.flatMap((r) => Object.keys(r)))];
      for (const c of cols) if (!IDENT.test(c)) throw new Error(`Kolom tidak valid: ${c}`);
      const valuesSql = input.map((row) =>
        `(${cols.map((c) => { params.push(serialize(row[c])); return `$${params.length}`; }).join(",")})`
      ).join(",");
      let sql = `INSERT INTO "${this.table}" (${cols.map((c) => `"${c}"`).join(",")}) VALUES ${valuesSql}`;
      if (this.op === "upsert") {
        const conflict = this.conflictColumns(input[0]);
        if (!conflict) throw new Error(`Upsert ${this.table}: kolom konflik tidak diketahui, isi onConflict`);
        const updates = cols.filter((c) => !conflict.includes(c));
        sql += ` ON CONFLICT (${conflict.map((c) => `"${c}"`).join(",")}) DO ` +
          (updates.length
            ? `UPDATE SET ${updates.map((c) => `"${c}" = EXCLUDED."${c}"`).join(", ")}`
            : "NOTHING");
      }
      sql += " RETURNING *";
      const res = await pool.query(sql, params);
      return { data: this.returningSet ? await this.shapePg(res.rows, this.returning) : [], count: null };
    }

    if (this.op === "update") {
      const cols = Object.keys(this.payload);
      for (const c of cols) if (!IDENT.test(c)) throw new Error(`Kolom tidak valid: ${c}`);
      const sets = cols.map((c) => { params.push(serialize(this.payload[c])); return `"${c}" = $${params.length}`; });
      const where = this.whereSql(params);
      const res = await pool.query(
        `UPDATE "${this.table}" SET ${sets.join(", ")}${where} RETURNING *`, params
      );
      return { data: this.returningSet ? await this.shapePg(res.rows, this.returning) : [], count: null };
    }

    const where = this.whereSql(params);
    const res = await pool.query(`DELETE FROM "${this.table}"${where} RETURNING *`, params);
    return { data: this.returningSet ? await this.shapePg(res.rows, this.returning) : [], count: null };
  }

  /** Bentuk baris pg + embed (query tambahan per embed, bukan N+1 per baris). */
  private async shapePg(rows: DemoRow[], items: SelectItem[] | null): Promise<any[]> {
    const normalized = rows.map(normalizeRow);
    if (!items) return normalized;
    const pool = getPool();
    const embedCache = new Map<string, Map<string, DemoRow>>();
    const collect = async (table: string, its: SelectItem[], data: DemoRow[]) => {
      for (const item of its) {
        if (!("embed" in item)) continue;
        const fkCol = resolveEmbedFk(table, item.embed);
        const ids = [...new Set(data.map((r) => r[fkCol]).filter((v) => v != null))];
        const key = `${item.embed.name}:${fkCol}`;
        if (!embedCache.has(key)) embedCache.set(key, new Map());
        const cache = embedCache.get(key)!;
        const missing = ids.filter((id) => !cache.has(String(id)));
        if (missing.length) {
          const res = await pool.query(
            `SELECT * FROM "${item.embed.name}" WHERE id IN (${missing.map((_, i) => `$${i + 1}`).join(",")})`,
            missing
          );
          for (const r of res.rows) cache.set(String(r.id), normalizeRow(r));
        }
        await collect(item.embed.name, item.embed.columns,
          ids.map((id) => cache.get(String(id))).filter(Boolean) as DemoRow[]);
      }
    };
    await collect(this.table, items, normalized);
    const lookup = (t: string, id: any) => {
      for (const [key, cache] of embedCache) {
        if (key.startsWith(`${t}:`) && cache.has(String(id))) return cache.get(String(id))!;
      }
      return null;
    };
    return this.shapeRows(normalized, items, lookup);
  }
}

/** FK cascade/set-null demo, cermin db/neon-schema.sql. */
const DEMO_CASCADE: Record<string, { table: string; col: string; action: "cascade" | "setnull" }[]> = {
  users: [
    { table: "profiles", col: "id", action: "cascade" },
    { table: "sessions", col: "user_id", action: "cascade" },
    { table: "oauth_accounts", col: "user_id", action: "cascade" },
    { table: "password_reset_tokens", col: "user_id", action: "cascade" },
    { table: "password_reset_tokens", col: "created_by", action: "setnull" },
    { table: "login_attempts", col: "user_id", action: "setnull" },
  ],
  profiles: [
    { table: "student_mentors", col: "student_id", action: "cascade" },
    { table: "student_mentors", col: "mentor_id", action: "cascade" },
    { table: "mentor_settings", col: "mentor_id", action: "cascade" },
    { table: "attendance_records", col: "student_id", action: "cascade" },
    { table: "leave_requests", col: "student_id", action: "cascade" },
    { table: "logbook_entries", col: "student_id", action: "cascade" },
    { table: "calendar_events", col: "student_id", action: "cascade" },
    { table: "notifications", col: "user_id", action: "cascade" },
    { table: "student_documents", col: "student_id", action: "cascade" },
  ],
};

function cascadeDemoDelete(
  tables: Record<string, DemoRow[]>,
  table: string,
  removed: DemoRow[]
): void {
  const ids = new Set(removed.map((r) => String(r.id)).filter((v) => v !== "undefined"));
  if (!ids.size) return;
  for (const rel of DEMO_CASCADE[table] ?? []) {
    const rows = tables[rel.table] ?? [];
    if (rel.action === "setnull") {
      for (const r of rows) if (ids.has(String(r[rel.col]))) r[rel.col] = null;
    } else {
      const gone = rows.filter((r) => ids.has(String(r[rel.col])));
      tables[rel.table] = rows.filter((r) => !ids.has(String(r[rel.col])));
      if (gone.length) cascadeDemoDelete(tables, rel.table, gone);
    }
  }
}

function shapeEmbedded(
  table: string,
  row: DemoRow,
  items: SelectItem[],
  lookup: (t: string, id: any) => DemoRow | null
): any {
  const shaped: any = {};
  for (const item of items) {
    if ("col" in item) {
      if (item.col === "*") Object.assign(shaped, row);
      else shaped[item.col] = row[item.col] ?? null;
    } else {
      const fkCol = resolveEmbedFk(table, item.embed);
      const target = row[fkCol] != null ? lookup(item.embed.name, row[fkCol]) : null;
      shaped[item.embed.alias ?? item.embed.name] = target
        ? shapeEmbedded(item.embed.name, target, item.embed.columns, lookup)
        : null;
    }
  }
  return shaped;
}

function sortRows(rows: DemoRow[], orders: { col: string; ascending: boolean }[]): DemoRow[] {
  if (!orders.length) return rows;
  return [...rows].sort((a, b) => {
    for (const o of orders) {
      const av = a[o.col] instanceof Date ? a[o.col].toISOString() : a[o.col];
      const bv = b[o.col] instanceof Date ? b[o.col].toISOString() : b[o.col];
      if (av == null && bv == null) continue;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (av < bv) return o.ascending ? -1 : 1;
      if (av > bv) return o.ascending ? 1 : -1;
    }
    return 0;
  });
}

function sliceRows(rows: DemoRow[], from: number | null, to: number | null, limit: number | null): DemoRow[] {
  if (from != null && to != null) return rows.slice(from, to + 1);
  if (limit != null) return rows.slice(0, limit);
  return rows;
}

function serialize(v: any): any {
  if (v === undefined) return null;
  if (v !== null && typeof v === "object" && !(v instanceof Date)) return JSON.stringify(v);
  return v;
}

/** Date pg → string ISO / tanggal, meniru JSON PostgREST lama. */
function normalizeRow(row: DemoRow): DemoRow {
  const out: DemoRow = {};
  for (const [k, v] of Object.entries(row)) {
    if (v instanceof Date) {
      // Kolom date murni (session_date, event_date, ...) tampil YYYY-MM-DD
      out[k] = /_date$/.test(k) || k === "start_date" || k === "end_date"
        ? v.toISOString().slice(0, 10)
        : v.toISOString();
    } else out[k] = v;
  }
  return out;
}

export interface DbClient {
  from(table: string): TableQuery;
}

/** Client DB server. Pengganti createClient/createAdminClient lama. */
export function createDbClient(): DbClient {
  return { from: (table: string) => new TableQuery(table) };
}
