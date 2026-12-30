"use client";


import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  PaperPlane as Send,
  Trash as Trash2,
  Spinner as Loader2,
  Megaphone,
} from "@coolicons/react";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  getStudyPrograms,
  getAnnouncements,
  sendAnnouncement,
  deleteAnnouncement,
} from "@/actions/broadcast";
import { formatDate } from "@/lib/utils";
import styles from "@/styles/pages/dashboard/admin/Broadcast.module.css";

type StudyProgram = { id: string; nama: string; kode: string };
type Announcement = {
  id: string;
  title: string;
  content: string;
  broadcastToAll: boolean;
  createdAt: string;
  recipients: string[];
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  attachmentType?: string | null;
  attachmentSize?: number | null;
};

export default function AdminBroadcastPage() {
  const [programs, setPrograms] = useState<StudyProgram[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [broadcastToAll, setBroadcastToAll] = useState(true);
  const [selectedPrograms, setSelectedPrograms] = useState<string[]>([]);
  const [attachment, setAttachment] = useState<File | null>(null);

  function loadData() {
    setLoading(true);
    Promise.all([getStudyPrograms(), getAnnouncements()]).then(
      ([progs, anns]) => {
        setPrograms(progs as unknown as StudyProgram[]);
        setAnnouncements(anns as unknown as Announcement[]);
        setLoading(false);
      },
    );
  }

  useEffect(() => {
    loadData();
  }, []);

  function toggleProgram(id: string) {
    setSelectedPrograms((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id],
    );
  }

  function handleBroadcastAllChange(val: boolean) {
    setBroadcastToAll(val);
    if (val) setSelectedPrograms([]);
  }

  function openForm() {
    setTitle("");
    setContent("");
    setBroadcastToAll(true);
    setSelectedPrograms([]);
    setAttachment(null);
    setError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      setError("Judul dan isi pengumuman harus diisi.");
      return;
    }
    if (!broadcastToAll && selectedPrograms.length === 0) {
      setError("Pilih minimal satu jurusan atau gunakan 'Semua Jurusan'.");
      return;
    }

    if (attachment && attachment.size > 4 * 1024 * 1024) {
      setError("Lampiran maksimal 4 MB per file. Kompres dulu ya.");
      return;
    }
    setIsSubmitting(true);
    const fd = new FormData();
    fd.set("title", title);
    fd.set("content", content);
    fd.set("broadcastToAll", String(broadcastToAll));
    fd.set("studyProgramIds", JSON.stringify(selectedPrograms));
    if (attachment) fd.set("attachment", attachment);
    const result = await sendAnnouncement(fd);
    setIsSubmitting(false);

    if (!result.success) {
      setError(result.message ?? "Gagal mengirim.");
      return;
    }

    setModalOpen(false);
    loadData();
  }

  async function handleDelete(id: string) {
    setConfirmDeleteId(id);
  }

  const confirmDeleteAction = async () => {
    if (!confirmDeleteId) return;
    await deleteAnnouncement(confirmDeleteId);
    setConfirmDeleteId(null);
    loadData();
  };

  return (
    <div className={styles.pageContainer}>
      <div className={styles.pageHeader}>
        <div>
          <h1>Broadcast Pengumuman</h1>
          <p>Kirim pengumuman ke siswa berdasarkan jurusan</p>
        </div>
        <Button onClick={openForm}>
          <Send className="h-4 w-4" /> Kirim Pengumuman
        </Button>
      </div>

      <Card>
        <CardHeader title="Riwayat Pengumuman" />

        {loading ? (
          <div className={styles.loadingSpinner}>
            <Loader2 className="h-6 w-6 animate-spin text-steel" />
          </div>
        ) : announcements.length === 0 ? (
          <p className={styles.emptyState}>Belum ada pengumuman</p>
        ) : (
          <div className={styles.announcementList}>
            {announcements.map((ann) => (
              <div key={ann.id} className={styles.announcementItem}>
                <div className={styles.announcementInner}>
                  <div className={styles.announcementIcon}>
                    <Megaphone className="h-4 w-4" />
                  </div>
                  <div className={styles.announcementContent}>
                    <p className={styles.announcementTitle}>{ann.title}</p>
                    <p className={styles.announcementBody}>{ann.content}</p>
                    {ann.attachmentUrl && (
                      <p className={styles.announcementBody}>
                        Lampiran {ann.attachmentType ?? ""}:{" "}
                        <a href={ann.attachmentUrl} target="_blank" rel="noreferrer" download>
                          {ann.attachmentName ?? "Buka lampiran"}
                        </a>
                      </p>
                    )}
                    <div className={styles.announcementMeta}>
                      {ann.broadcastToAll ? (
                        <Badge tone="success">Semua Jurusan</Badge>
                      ) : (
                        ann.recipients?.map((spId) => {
                          const prog = programs.find((p) => p.id === spId);
                          return (
                            <Badge key={spId} tone="neutral">
                              {prog?.nama ?? spId}
                            </Badge>
                          );
                        })
                      )}
                      <span className={styles.announcementDate}>
                        {formatDate(ann.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>
                <Button variant="ghost" aria-label="Hapus pengumuman" onClick={() => handleDelete(ann.id)}>
                  <Trash2 className="h-4 w-4 text-danger" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setError(null);
        }}
        title="Kirim Pengumuman"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Judul</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              type="text"
              required
              placeholder="Pengumuman Libur PKL"
              className={styles.formInput}
            />
          </div>
          <div className={styles.formGroup}>
            <div className="flex justify-between items-center">
              <label className={styles.formLabel}>Isi Pengumuman</label>
              <span className="text-xs text-mist-dim">
                {content.length}/500
              </span>
            </div>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              maxLength={500}
              rows={4}
              required
              placeholder="Tulis pengumuman..."
              className={styles.formTextarea}
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Target Jurusan</label>
            <div className="mt-2 space-y-2">
              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  checked={broadcastToAll}
                  onChange={(e) => handleBroadcastAllChange(e.target.checked)}
                  className="h-5 w-5 shrink-0 rounded border-deep/20 accent-[#2563eb]"
                />
                <span>Semua Jurusan</span>
              </label>
              {!broadcastToAll && (
                <div className={styles.checkboxGroup}>
                  {programs.map((prog) => (
                    <label key={prog.id} className={styles.programCheckbox}>
                      <input
                        type="checkbox"
                        checked={selectedPrograms.includes(prog.id)}
                        onChange={() => toggleProgram(prog.id)}
                        className="h-5 w-5 shrink-0 rounded border-deep/20 accent-[#2563eb]"
                      />
                      <span>
                        {prog.nama} ({prog.kode})
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className={styles.formGroup}>
            <label className={styles.formLabel} htmlFor="broadcast-attachment">
              Lampiran gambar / PDF surat resmi (opsional, maks 4 MB)
            </label>
            <input
              id="broadcast-attachment"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,application/pdf,image/*"
              onChange={(e) => setAttachment(e.target.files?.[0] ?? null)}
              className={styles.formInput}
            />
            {attachment && (
              <p className={styles.announcementBody}>
                {attachment.name} ({(attachment.size / 1024 / 1024).toFixed(2).replace(".", ",")} MB)
              </p>
            )}
          </div>

          {error && <p className={styles.formError}>{error}</p>}

          <div className={styles.modalActions}>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setModalOpen(false);
                setError(null);
              }}
            >
              Batal
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <Send className="h-4 w-4" /> Kirim
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!confirmDeleteId}
        onClose={() => setConfirmDeleteId(null)}
        onConfirm={confirmDeleteAction}
        title="Hapus Pengumuman"
        message="Hapus pengumuman ini?"
        confirmLabel="Hapus"
        variant="danger"
      />
    </div>
  );
}
