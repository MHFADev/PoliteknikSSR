"use client";


import { useState, useEffect } from "react";
import {
  Spinner as Loader2,
  Megaphone,
} from "@coolicons/react";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { getAnnouncementsForStudent } from "@/actions/broadcast";
import { formatDate } from "@/lib/utils";
import styles from "@/styles/pages/dashboard/siswa/Pengumuman.module.css";

type Announcement = {
  id: string;
  title: string;
  content: string;
  broadcastToAll: boolean;
  createdAt: string;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  attachmentType?: string | null;
};

export default function SiswaPengumumanPage() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/me", { cache: "no-store" })
      .then((r) => r.json())
      .then(({ user }) => {
        if (!user) { setLoading(false); return; }
        return getAnnouncementsForStudent(user.id, user.jurusan_id ?? null).then((data) => {
          setAnnouncements(data as unknown as Announcement[]);
          setLoading(false);
        });
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <div className={styles.pageContainer}>
      <div className={styles.pageHeader}>
        <h1>Pengumuman</h1>
        <p>Pengumuman dan informasi dari admin PKL.</p>
      </div>

      {loading ? (
        <div className={styles.loadingSpinner}><Loader2 className="h-6 w-6 animate-spin text-steel" /></div>
      ) : announcements.length === 0 ? (
        <p className={styles.emptyState}>Belum ada pengumuman.</p>
      ) : (
        <div className={styles.announcementList}>
          {announcements.map((ann) => (
            <Card key={ann.id}>
              <div className={styles.announcementInner}>
                <div className={styles.announcementIcon}>
                  <Megaphone className="h-5 w-5" />
                </div>
                <div className={styles.announcementContent}>
                  <div className={styles.announcementTitleRow}>
                    <h3 className={styles.announcementTitle}>{ann.title}</h3>
                    {ann.broadcastToAll && <Badge tone="success">Semua Jurusan</Badge>}
                  </div>
                  <p className={styles.announcementBody}>{ann.content}</p>
                  {ann.attachmentUrl && ann.attachmentType === "Gambar" && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={ann.attachmentUrl} alt={ann.attachmentName ?? "Lampiran pengumuman"} style={{ maxWidth: "100%", borderRadius: 12, marginTop: 8 }} />
                  )}
                  {ann.attachmentUrl && (
                    <p className={styles.announcementBody} style={{ marginTop: 8 }}>
                      <a href={ann.attachmentUrl} target="_blank" rel="noreferrer" download style={{ color: "#2563eb", fontWeight: 700 }}>
                        {ann.attachmentType === "PDF" ? "Buka / unduh PDF" : "Buka / unduh lampiran"}: {ann.attachmentName ?? "lampiran"}
                      </a>
                    </p>
                  )}
                  <p className={styles.announcementDate}>{formatDate(ann.createdAt)}</p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
