/*
 * report.ts — Pengiriman laporan ke Discord webhook.
 * Payload murni + pengirim dengan timeout/retry agar bisa diuji
 * dengan webhook mock lokal tanpa menyentuh Discord asli.
 */

export const REPORT_TYPES = ["Bug", "Saran", "Masalah Akun", "Lainnya"] as const;

/* Warna + ikon kategori konsisten dengan dialog Lapor di aplikasi. */
const TYPE_META: Record<string, { color: number; icon: string; title: string }> = {
  Bug: { color: 0xef4444, icon: "🐞", title: "Laporan Bug / Error" },
  Saran: { color: 0xf59e0b, icon: "💡", title: "Saran Baru" },
  "Masalah Akun": { color: 0xf97316, icon: "⚠️", title: "Masalah Akun" },
  Lainnya: { color: 0x64748b, icon: "💬", title: "Laporan Lainnya" },
};

const ROLE_LABELS: Record<string, string> = {
  siswa: "Siswa",
  pembimbing: "Pembimbing",
  admin: "Admin",
  owner: "Owner",
  root: "Root",
};

/* Ikon situs live (persegi) untuk avatar webhook + footer embed. */
const SITE_ICON_URL = "https://pkl.politeknikssr.web.id/favicon.png";

/** Potong teks ke batas Discord dengan penanda, tidak memotong di tengah kata bila bisa. */
function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 14);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}… (dipotong)`;
}

/**
 * Isi pesan pelapor: teks normal kontras penuh (BUKAN blockquote pudar)
 * agar langsung terbaca di Discord desktop + HP. Heading markdown dari
 * isi pesan dinetralkan supaya tidak menyaingi heading "Pesan Laporan".
 */
function plainMessage(message: string): string {
  return truncate(sanitizeReportMessage(message.trim()), 3500)
    .split("\n")
    .map((line) => line.replace(/^(#{1,3})\s/, "\\$1 "))
    .join("\n");
}

/** Ringkasan satu baris untuk content webhook (terlihat di notifikasi). */
function messageSummary(message: string): string {
  const oneLine = sanitizeReportMessage(message.trim()).replace(/\s+/g, " ");
  return truncate(oneLine, 140);
}

export function isReportType(value: unknown): value is (typeof REPORT_TYPES)[number] {
  return typeof value === "string" && (REPORT_TYPES as readonly string[]).includes(value);
}

/** Netralkan mention massal/pengguna dari isi laporan. */
export function sanitizeReportMessage(message: string): string {
  return message
    .replace(/@(everyone|here)/gi, "@\u200b$1")
    .replace(/<@([!&]?\d+)>/g, "<@\u200b$1>");
}

/** Discord embed hanya menerima URL http(s); data URI/relatif ditolak 400. */
export function validAvatarUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

export const REPORT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const REPORT_IMAGE_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** Validasi gambar lampiran (client + server memakai aturan sama). */
export function validateReportImage(type: string, size: number): string | null {
  if (!REPORT_IMAGE_TYPES[type]) return "Screenshot harus berupa gambar PNG, JPG, WebP, atau GIF.";
  if (size <= 0) return "File screenshot kosong.";
  if (size > REPORT_IMAGE_MAX_BYTES) return "Screenshot maksimal 5 MB. Perkecil dulu ya.";
  return null;
}

/** Nama file lampiran aman, tidak pernah memakai nama asli dari user. */
export function reportAttachmentName(type: string): string {
  return `screenshot-laporan.${REPORT_IMAGE_TYPES[type] ?? "png"}`;
}

export interface ReportPayloadInput {
  attachmentName?: string | null;
  type: string;
  message: string;
  fullName: string | null;
  role: string | null;
  email: string | null;
  avatarUrl: string | null;
  devRoleId?: string | null;
}

export function buildDiscordReportPayload(input: ReportPayloadInput) {
  const avatar = validAvatarUrl(input.avatarUrl);
  const mention = input.devRoleId ? `<@&${input.devRoleId}>` : "@here";
  const meta = TYPE_META[input.type] ?? { color: 0x6366f1, icon: "📬", title: "Laporan Baru" };
  const reporterName = truncate(input.fullName?.trim() || "Tidak dikenal", 256);
  const roleLabel = input.role ? ROLE_LABELS[input.role] ?? input.role : "-";
  const embed: Record<string, unknown> = {
    author: avatar ? { name: reporterName, icon_url: avatar } : { name: reporterName },
    title: truncate(`${meta.icon} ${meta.title}`, 256),
    // Pesan pelapor PALING ATAS dan paling menonjol: heading tebal +
    // teks normal. Meta kategori/role di bawahnya, satu kolom penuh
    // agar rapih di Discord HP sempit maupun desktop.
    description:
      `## 📝 Pesan Laporan\n${plainMessage(input.message)}\n\n` +
      `— ${meta.icon} **${input.type}** • ${roleLabel}`,
    color: meta.color,
    fields: [
      {
        name: "Pelapor",
        value: truncate(
          input.email ? `**${reporterName}** • \`${input.email}\`` : `**${reporterName}**`,
          1024
        ),
        inline: false,
      },
    ],
    ...(input.attachmentName ? { image: { url: `attachment://${input.attachmentName}` } } : {}),
    footer: { text: "Sistem Laporan PKL • Politeknik SSR", icon_url: SITE_ICON_URL },
    timestamp: new Date().toISOString(),
  };
  return {
    username: "Laporan PKL",
    avatar_url: SITE_ICON_URL,
    content: `${mention} **Laporan ${input.type} baru:** ${messageSummary(input.message)}`,
    embeds: [embed],
    allowed_mentions: input.devRoleId
      ? { parse: [], roles: [input.devRoleId] }
      : { parse: ["everyone"] },
  };
}

export type ReportSendResult =
  | { ok: true }
  | { ok: false; reason: "not-configured" | "invalid-webhook" | "rejected" | "rate-limited" | "timeout" | "network"; status?: number };

export function isDiscordWebhookUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      (parsed.hostname === "discord.com" || parsed.hostname === "discordapp.com") &&
      parsed.pathname.startsWith("/api/webhooks/")
    );
  } catch {
    return false;
  }
}

type FetchImpl = typeof fetch;

export interface ReportAttachment { name: string; type: string; data: Blob }

export async function sendDiscordReport(
  webhookUrl: string | undefined,
  payload: unknown,
  fetchImpl: FetchImpl = fetch,
  timeoutMs = 8000,
  attachment?: ReportAttachment | null
): Promise<ReportSendResult> {
  if (!webhookUrl) return { ok: false, reason: "not-configured" };
  if (!isDiscordWebhookUrl(webhookUrl)) return { ok: false, reason: "invalid-webhook" };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      // Dengan lampiran: multipart payload_json + files[0], embed menunjuk attachment://.
      let body: BodyInit;
      const headers: Record<string, string> = {};
      if (attachment) {
        const form = new FormData();
        form.append("payload_json", JSON.stringify(payload));
        form.append("files[0]", attachment.data, attachment.name);
        body = form;
      } else {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(payload);
      }
      const res = await fetchImpl(webhookUrl, {
        method: "POST",
        headers,
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) return { ok: true };
      // Log status saja, tidak pernah URL webhook (secret).
      console.error(`[report] Discord webhook menolak: HTTP ${res.status}`);
      if (res.status === 429 && attempt === 0) {
        let waitMs = 1000;
        try {
          const body = (await res.clone().json()) as { retry_after?: number };
          if (body.retry_after) waitMs = Math.min(body.retry_after * 1000, 3000);
        } catch { /* abaikan */ }
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      if (res.status >= 500 && attempt === 0) continue;
      return {
        ok: false,
        reason: res.status === 429 ? "rate-limited" : res.status === 401 || res.status === 404 ? "invalid-webhook" : "rejected",
        status: res.status,
      };
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      console.error(`[report] Gagal menghubungi Discord webhook: ${name || "network"}`);
      if (attempt === 0 && name !== "TimeoutError" && name !== "AbortError") continue;
      return { ok: false, reason: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network" };
    }
  }
  return { ok: false, reason: "network" };
}

/*
 * Rate limit per user di memori instance (anti-spam dasar).
 * Serverless: tiap instance hitung sendiri — cukup menahan spam
 * klik, bukan pengganti rate limit terdistribusi.
 */
const reportHits = new Map<string, number[]>();
export function checkReportRateLimit(userId: string, now = Date.now(), limit = 3, windowMs = 60_000): boolean {
  const hits = (reportHits.get(userId) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    reportHits.set(userId, hits);
    return false;
  }
  hits.push(now);
  reportHits.set(userId, hits);
  return true;
}

export function reportErrorMessage(result: Extract<ReportSendResult, { ok: false }>): string {
  switch (result.reason) {
    case "not-configured":
      return "Fitur laporan belum dikonfigurasi di server. Hubungi admin.";
    case "invalid-webhook":
      return "Konfigurasi laporan di server tidak valid. Hubungi admin.";
    case "rate-limited":
      return "Terlalu banyak laporan. Tunggu sebentar lalu coba lagi.";
    case "timeout":
      return "Server laporan tidak merespons. Coba lagi sebentar lagi.";
    case "rejected":
      return `Discord menolak laporan (HTTP ${result.status ?? "?"}). Coba lagi nanti.`;
    default:
      return "Gagal menghubungi server laporan. Periksa koneksi lalu coba lagi.";
  }
}
