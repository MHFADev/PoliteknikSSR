"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { uploadStudentFile, deleteMyUpload, type StudentUpload } from "@/actions/uploads";
import {
  UPLOAD_CATEGORIES,
  UPLOAD_ACCEPT,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_LABEL,
  formatBytes,
  type UploadCategory,
} from "@/lib/uploads";
import styles from "@/styles/components/uploads/Upload.module.css";

function fmtDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric", month: "long", year: "numeric",
      hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta",
    }).format(new Date(iso)) + " WIB";
  } catch { return iso; }
}

export function UploadManager({ category, uploads }: { category: UploadCategory; uploads: StudentUpload[] }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const label = UPLOAD_CATEGORIES[category].label;

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null); setSuccess(null);
    const fd = new FormData(e.currentTarget);
    const file = fd.get("file") as File | null;
    if (!file || file.size === 0) { setError("Pilih file dulu: PDF, foto, atau video."); return; }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError(`Ukuran file maksimal ${MAX_UPLOAD_LABEL} per file. File ini ${formatBytes(file.size)}, kompres dulu ya.`);
      return;
    }
    start(async () => {
      const res = await uploadStudentFile(category, fd);
      if (!res.success) { setError(res.message); return; }
      setSuccess(`${label} berhasil terkirim. Pembimbing dan admin bisa melihatnya.`);
      formRef.current?.reset();
      router.refresh();
    });
  }

  function onDelete(u: StudentUpload) {
    if (!window.confirm(`Hapus upload "${u.title}"?`)) return;
    start(async () => {
      const res = await deleteMyUpload(u.id);
      if (!res.success) { setError(res.message); return; }
      router.refresh();
    });
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1>{label}</h1>
        <p>Upload file PDF, foto, atau video. Maksimal {MAX_UPLOAD_LABEL} per file supaya ringan dibuka pembimbing dan admin.</p>
      </div>

      <form ref={formRef} className={styles.card} onSubmit={onSubmit}>
        <label className={styles.label} htmlFor="upload-title">Judul</label>
        <input id="upload-title" name="title" className={styles.input} required minLength={3} maxLength={150}
          placeholder={`Judul ${UPLOAD_CATEGORIES[category].title.toLowerCase()} kamu`} />
        <div style={{ marginTop: "1rem" }}>
          <label className={styles.label} htmlFor="upload-file">File (PDF / Foto / Video)</label>
          <input id="upload-file" name="file" type="file" className={styles.fileInput} required accept={UPLOAD_ACCEPT} />
          <p className={styles.hint}>PDF, JPG, PNG, WEBP, GIF, MP4, WEBM, atau MOV. Maksimal {MAX_UPLOAD_LABEL} per file, foto otomatis dikompres.</p>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {success && <p className={styles.success} role="status">{success}</p>}
        <button type="submit" className={styles.btn} disabled={pending}>
          {pending ? "Mengupload…" : label}
        </button>
      </form>

      <div className={styles.card}>
        <h2 style={{ margin: "0 0 0.4rem", fontSize: "1.05rem", color: "#0f172a" }}>Upload saya ({uploads.length})</h2>
        {uploads.length === 0 ? (
          <p className={styles.empty}>Belum ada upload di kategori ini. Upload pertamamu lewat formulir di atas.</p>
        ) : (
          <div className={styles.list}>
            {uploads.map((u) => (
              <div key={u.id} className={styles.item}>
                <span className={styles.badge}>{u.fileType}</span>
                <div className={styles.meta}>
                  <div className={styles.metaTitle}>{u.title}</div>
                  <div className={styles.metaSub}>
                    {u.fileName} · {formatBytes(u.fileSize)} · {fmtDate(u.createdAt)} · Status: Terkirim
                  </div>
                </div>
                <div className={styles.actions}>
                  <a className={styles.linkBtn} href={u.fileUrl} target="_blank" rel="noopener noreferrer">Buka file</a>
                  <button type="button" className={styles.delBtn} disabled={pending} onClick={() => onDelete(u)}>Hapus</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function StaffUploadList({ uploads, scopeLabel }: { uploads: StudentUpload[]; scopeLabel: string }) {
  const [filter, setFilter] = useState<"semua" | UploadCategory>("semua");
  const shown = filter === "semua" ? uploads : uploads.filter((u) => u.category === filter);
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1>Upload Siswa</h1>
        <p>{scopeLabel} Tugas, kegiatan, dan jurnal harian yang diupload siswa tampil di sini.</p>
      </div>
      <div className={styles.filterRow} role="group" aria-label="Filter kategori upload">
        {(["semua", "tugas", "kegiatan", "jurnal-harian"] as const).map((c) => (
          <button key={c} type="button" aria-pressed={filter === c}
            className={`${styles.chip} ${filter === c ? styles.chipActive : ""}`}
            onClick={() => setFilter(c)}>
            {c === "semua" ? "Semua" : UPLOAD_CATEGORIES[c].title}
          </button>
        ))}
      </div>
      <div className={styles.card}>
        {shown.length === 0 ? (
          <p className={styles.empty}>Belum ada upload siswa di kategori ini.</p>
        ) : (
          <div className={styles.list}>
            {shown.map((u) => (
              <div key={u.id} className={styles.item}>
                <span className={styles.badge}>{UPLOAD_CATEGORIES[u.category].title} · {u.fileType}</span>
                <div className={styles.meta}>
                  <div className={styles.metaTitle}>{u.title}</div>
                  <div className={styles.metaSub}>
                    {u.studentName}{u.studentClass ? ` · Kelas ${u.studentClass}` : ""}{u.schoolName ? ` · ${u.schoolName}` : ""}
                    <br />{u.fileName} · {formatBytes(u.fileSize)} · {fmtDate(u.createdAt)}
                  </div>
                </div>
                <div className={styles.actions}>
                  <a className={styles.linkBtn} href={u.fileUrl} target="_blank" rel="noopener noreferrer">Buka / unduh</a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
