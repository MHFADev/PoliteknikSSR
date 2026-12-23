"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { requireCaller, STAFF_ROLES } from "@/lib/auth/guard";

type Notif = { user_id: string; title: string; message?: string; link?: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeNotif(item: unknown): Notif | null {
  if (!item || typeof item !== "object") return null;
  const n = item as Notif;
  if (typeof n.user_id !== "string" || !UUID_RE.test(n.user_id)) return null;
  const title = typeof n.title === "string" ? n.title.trim() : "";
  if (!title || title.length > 200) return null;
  const message =
    n.message == null ? undefined : typeof n.message === "string" ? n.message.slice(0, 500) : undefined;
  // Link hanya path internal dashboard, bukan URL eksternal.
  const link =
    typeof n.link === "string" && /^\/dashboard\/[a-z0-9\-_/]*$/i.test(n.link) && n.link.length <= 200
      ? n.link
      : undefined;
  return { user_id: n.user_id, title, message, link };
}

/**
 * Insert notifications (service role — bypass RLS). Dipanggil dari server action lain,
 * tapi tetap endpoint terbuka, jadi pemanggil diverifikasi di sini:
 * - staff/admin/owner/root: boleh ke siapa pun (broadcast, hasil review, nilai).
 * - siswa: hanya ke pembimbingnya sendiri atau dirinya (pengajuan izin/logbook
 *   memberi tahu pembimbing). Notifikasi palsu ke user lain dibuang.
 */
export async function createNotifications(items: Notif[]): Promise<void> {
  if (!Array.isArray(items) || !items.length) return;
  try {
    const caller = await requireCaller();
    if (!caller) return;

    const clean = items
      .slice(0, 5000)
      .map(sanitizeNotif)
      .filter((n): n is Notif => n !== null);
    if (!clean.length) return;

    let allowed = clean;
    if (!STAFF_ROLES.includes(caller.role)) {
      const db = createAdminClient();
      const { data: mentorRows } = await db
        .from("student_mentors")
        .select("mentor_id")
        .eq("student_id", caller.id);
      const allowedRecipients = new Set<string>([
        caller.id,
        ...(mentorRows || []).map((r: any) => r.mentor_id as string),
      ]);
      allowed = clean.filter((n) => allowedRecipients.has(n.user_id)).slice(0, 5);
      if (!allowed.length) return;
    }

    const db = createAdminClient();
    await db.from("notifications").insert(allowed);
  } catch {
    // notif jangan sampai menggagalkan aksi utama
  }
}

/**
 * Unread notification counts per link, untuk badge di sidebar.
 * Hanya notifikasi milik caller.
 */
export async function getUnreadNotificationCounts(): Promise<Record<string, number>> {
  const caller = await requireCaller();
  if (!caller) return {};

  const db = createClient();
  const { data } = await db
    .from("notifications")
    .select("link")
    .eq("user_id", caller.id)
    .eq("is_read", false)
    .not("link", "is", null)
    .limit(1000);

  const counts: Record<string, number> = {};
  for (const n of data || []) {
    const l = n.link as string;
    counts[l] = (counts[l] || 0) + 1;
  }
  return counts;
}

/**
 * Tandai semua notifikasi user dengan link tertentu sebagai sudah dibaca.
 * Hanya notifikasi milik caller.
 */
export async function markNotificationsRead(link: string): Promise<void> {
  const caller = await requireCaller();
  if (!caller) return;
  if (typeof link !== "string" || !link.startsWith("/") || link.length > 200) return;

  const db = createClient();
  await db
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", caller.id)
    .eq("link", link)
    .eq("is_read", false);
}
