// ============================================================
// PgAnnouncementRepository — Implementasi IAnnouncementRepository
// ============================================================
// Menangani broadcast pengumuman dari admin ke siswa.
//
// Dua mode broadcast:
// 1. broadcastToAll = true → semua siswa menerima
// 2. broadcastToAll = false → hanya siswa di studyProgramIds tertentu
//
// Mapping Pg (snake_case) → Domain (camelCase):
// - broadcast_to_all → broadcastToAll
// - created_by → createdBy
// - created_at → createdAt
// - study_program_id di-perpetuate sebagai string di recipients[]
// ============================================================

import { createDbClient } from "@/lib/db/table";
import { isDemoMode } from "@/lib/db/mode";
import { query } from "@/lib/db/pool";
import type { Announcement, CreateAnnouncementInput } from "../types";
import type { IAnnouncementRepository } from "../interfaces/IAnnouncementRepository";

/** Mapping baris Pg ke tipe domain Announcement */
function mapAnnouncement(row: any): Announcement {
  const recipients: string[] = [];
  if (row.announcement_recipients && Array.isArray(row.announcement_recipients)) {
    for (const r of row.announcement_recipients) {
      if (r.study_program_id) recipients.push(r.study_program_id);
    }
  }

  return {
    id: row.id,
    title: row.title,
    content: row.content,
    createdBy: row.created_by,
    createdAt: row.created_at,
    broadcastToAll: row.broadcast_to_all,
    recipients,
    attachmentUrl: row.attachment_url ?? null,
    attachmentName: row.attachment_name ?? null,
    attachmentType: row.attachment_type ?? null,
    attachmentSize: row.attachment_size != null ? Number(row.attachment_size) : null,
  };
}

// Kolom pengumuman saja. Recipients diambil query terpisah karena builder
// Neon tidak mendukung embed reverse-FK announcements -> recipients;
// nested select lama membuat query gagal dan broadcast tampil kosong.
const ANNOUNCEMENT_COLUMNS =
  "id, title, content, created_by, created_at, broadcast_to_all, attachment_url, attachment_name, attachment_type, attachment_size";

// Kolom lampiran broadcast (gambar/PDF surat resmi), idempotent.
let columnsReady: Promise<void> | null = null;
async function ensureAttachmentColumns(): Promise<void> {
  if (isDemoMode()) return;
  if (!columnsReady) {
    columnsReady = (async () => {
      await query(`alter table public.announcements
        add column if not exists attachment_url text,
        add column if not exists attachment_name text,
        add column if not exists attachment_type text,
        add column if not exists attachment_size bigint`);
    })().catch((e) => { columnsReady = null; throw e; });
  }
  return columnsReady;
}

async function attachRecipients(rows: any[]): Promise<any[]> {
  if (rows.length === 0) return rows;
  const db = createDbClient();
  const { data: recipients } = await db
    .from("announcement_recipients")
    .select("announcement_id, study_program_id")
    .in("announcement_id", rows.map((r) => r.id));
  const byAnnouncement = new Map<string, any[]>();
  for (const r of recipients ?? []) {
    const list = byAnnouncement.get(r.announcement_id) ?? [];
    list.push(r);
    byAnnouncement.set(r.announcement_id, list);
  }
  return rows.map((r) => ({
    ...r,
    announcement_recipients: byAnnouncement.get(r.id) ?? [],
  }));
}

export class PgAnnouncementRepository implements IAnnouncementRepository {
  /**
   * getAll — Ambil semua pengumuman
   * @returns Array pengumuman
   */
  async getAll(): Promise<Announcement[]> {
    await ensureAttachmentColumns();
    const db = createDbClient();

    const { data } = await db
      .from("announcements")
      .select(ANNOUNCEMENT_COLUMNS)
      .order("created_at", { ascending: false })
      .limit(1000);

    if (!data) return [];
    return (await attachRecipients(data)).map(mapAnnouncement);
  }

  /**
   * getForStudent — Ambil pengumuman yang relevan untuk siswa
   *
   * Alur:
   * 1. Ambil semua pengumuman (termasuk recipients)
   * 2. Filter yang dibuat dalam 2 hari terakhir
   * 3. Filter: broadcast_to_all → tampilkan, atau siswa masuk recipient
   *
   * @param studentId — UUID siswa
   * @param jurusanId — UUID program studi siswa
   * @returns Array pengumuman (broadcast + spesifik jurusan)
   */
  async getForStudent(studentId: string, jurusanId: string): Promise<Announcement[]> {
    await ensureAttachmentColumns();
    const db = createDbClient();

    // --- Filter pengumuman 2 hari terakhir di query, bukan ambil
    // semua pengumuman sepanjang masa lalu buang di memori. ---
    const twoDaysAgo = new Date();
    twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
    twoDaysAgo.setHours(0, 0, 0, 0);

    const { data } = await db
      .from("announcements")
      .select(ANNOUNCEMENT_COLUMNS)
      .gte("created_at", twoDaysAgo.toISOString())
      .order("created_at", { ascending: false })
      .limit(100);

    if (!data) return [];

    const withRecipients = await attachRecipients(data);
    const filtered = withRecipients.filter((a: any) => {
      const createdAt = new Date(a.created_at);
      if (createdAt < twoDaysAgo) return false;

      if (a.broadcast_to_all) return true;
      if (!jurusanId) return false;
      return a.announcement_recipients?.some(
        (r: any) => r.study_program_id === jurusanId
      );
    });

    return filtered.map(mapAnnouncement);
  }

  /**
   * create — Buat pengumuman baru
   *
   * Alur:
   * 1. Insert pengumuman ke tabel announcements
   * 2. Jika tidak broadcast_to_all, insert recipients per program studi
   *
   * @param input — Data pengumuman (CreateAnnouncementInput)
   *              studyProgramIds diabaikan jika broadcastToAll = true
   * @returns ID pengumuman atau error
   */
  async create(input: CreateAnnouncementInput): Promise<{ id?: string; error?: string }> {
    await ensureAttachmentColumns();
    const db = createDbClient();

    // --- Insert pengumuman ---
    const { data: announcement, error: insertError } = await db
      .from("announcements")
      .insert({
        title: input.title,
        content: input.content,
        broadcast_to_all: input.broadcastToAll,
        created_by: input.createdBy,
        attachment_url: input.attachmentUrl ?? null,
        attachment_name: input.attachmentName ?? null,
        attachment_type: input.attachmentType ?? null,
        attachment_size: input.attachmentSize ?? null,
      })
      .select("id")
      .single();

    if (insertError) return { error: insertError.message };

    // --- Insert recipients jika tidak broadcast ke semua ---
    if (!input.broadcastToAll && input.studyProgramIds.length > 0) {
      const recipients = input.studyProgramIds.map((spId) => ({
        announcement_id: announcement.id,
        study_program_id: spId,
      }));

      const { error: recipientsError } = await db
        .from("announcement_recipients")
        .insert(recipients);

      if (recipientsError) return { error: recipientsError.message };
    }

    return { id: announcement.id };
  }

  /**
   * delete — Hapus pengumuman
   * @param id — UUID pengumuman
   */
  async delete(id: string): Promise<{ error?: string }> {
    const db = createDbClient();

    const { error } = await db.from("announcements").delete().eq("id", id);

    if (error) return { error: error.message };
    return {};
  }
}
