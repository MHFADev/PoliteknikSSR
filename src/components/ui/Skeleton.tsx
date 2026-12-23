/**
 * Skeleton — placeholder loading yang meniru layout halaman asli
 * ===============================================================
 * Dipakai oleh loading.tsx per segmen (App Router) supaya saat data
 * server dimuat, sidebar/bottom nav dari layout tetap tampil dan
 * area konten sudah berbentuk seperti halaman tujuan (tanpa
 * layout-shift, tanpa spinner polos di tengah layar kosong).
 *
 * Cara pakai:
 *   <SkeletonPage label="Memuat data pengguna…">
 *     <PageHeaderSkeleton action />
 *     <StatCardsSkeleton count={4} />
 *     <TableSkeleton rows={6} cols={5} />
 *   </SkeletonPage>
 *
 * Aksesibilitas: wrapper role="status" + aria-busy + label "Memuat…"
 * untuk pembaca layar; blok visualnya aria-hidden. Animasi shimmer
 * halus dan mati total pada prefers-reduced-motion (lihat CSS).
 */

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import styles from "@/styles/components/ui/Skeleton.module.css";

/** Satu blok placeholder. Ukuran lewat className (mis. "h-4 w-24"). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn(styles.skeleton, className)} />;
}

/**
 * Wrapper satu halaman loading: mengumumkan status ke pembaca layar
 * sekali saja, sisanya murni visual.
 */
export function SkeletonPage({
  label = "Memuat…",
  children,
}: {
  label?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className={styles.page}>
      <span className={styles.srOnly}>{label}</span>
      <div aria-hidden="true" className={styles.pageInner}>
        {children}
      </div>
    </div>
  );
}

/** Header halaman: judul besar + subjudul, opsional tombol aksi kanan. */
export function PageHeaderSkeleton({ action = false }: { action?: boolean }) {
  return (
    <div className={styles.header}>
      <div className={styles.headerText}>
        <Skeleton className={styles.title} />
        <Skeleton className={styles.subtitle} />
      </div>
      {action && <Skeleton className={styles.headerAction} />}
    </div>
  );
}

/** Baris kartu statistik (label kecil, angka besar, keterangan). */
export function StatCardsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className={styles.statGrid}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={styles.card}>
          <Skeleton className={styles.statLabel} />
          <Skeleton className={styles.statValue} />
          <Skeleton className={styles.statHint} />
        </div>
      ))}
    </div>
  );
}

/** Toolbar filter/pencarian di atas tabel atau daftar. */
export function ToolbarSkeleton({ controls = 3 }: { controls?: number }) {
  return (
    <div className={styles.toolbar}>
      {Array.from({ length: controls }).map((_, i) => (
        <Skeleton key={i} className={styles.toolbarControl} />
      ))}
    </div>
  );
}

/**
 * Tabel dalam kartu: baris header + N baris data.
 * Di layar sempit kolom ke-4 dst disembunyikan (CSS) supaya tidak
 * overflow — sama seperti tabel asli yang menyembunyikan kolom.
 */
export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  const cells = (head: boolean) =>
    Array.from({ length: cols }).map((_, c) => (
      <Skeleton
        key={c}
        className={cn(head ? styles.tableHeadCell : styles.tableCell, c >= 3 && styles.hideMobile)}
      />
    ));
  return (
    <div className={styles.cardFlush}>
      <div className={styles.tableRowHead}>{cells(true)}</div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className={styles.tableRow}>
          {cells(false)}
        </div>
      ))}
    </div>
  );
}

/** Daftar kartu (pengumuman, riwayat, pengajuan): ikon/avatar + teks. */
export function CardListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className={styles.cardList}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={styles.listItem}>
          <Skeleton className={styles.listAvatar} />
          <div className={styles.listText}>
            <Skeleton className={styles.listTitle} />
            <Skeleton className={styles.listBody} />
            <Skeleton className={styles.listMeta} />
          </div>
          <Skeleton className={styles.listBadge} />
        </div>
      ))}
    </div>
  );
}

/** Kartu formulir: beberapa field label+input dan tombol kirim. */
export function FormSkeleton({ fields = 3 }: { fields?: number }) {
  return (
    <div className={styles.card}>
      {Array.from({ length: fields }).map((_, i) => (
        <div key={i} className={styles.field}>
          <Skeleton className={styles.fieldLabel} />
          <Skeleton className={styles.fieldInput} />
        </div>
      ))}
      <Skeleton className={styles.formButton} />
    </div>
  );
}

/** Grid kartu generik (mis. pilihan ekspor, ringkasan dua kolom). */
export function CardGridSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className={styles.cardGrid}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={styles.card}>
          <Skeleton className={styles.listAvatar} />
          <Skeleton className={styles.listTitle} />
          <Skeleton className={styles.listBody} />
          <Skeleton className={styles.formButton} />
        </div>
      ))}
    </div>
  );
}

/** Banner lebar di atas konten (pengingat siswa, status GPS, dsb). */
export function BannerSkeleton() {
  return (
    <div className={styles.banner}>
      <Skeleton className={styles.listAvatar} />
      <div className={styles.listText}>
        <Skeleton className={styles.listTitle} />
        <Skeleton className={styles.listBody} />
      </div>
    </div>
  );
}

/**
 * Kalender bulanan + agenda: nav bulan, kepala hari, grid 5 minggu,
 * dan daftar agenda di samping (di bawah grid pada layar sempit) —
 * meniru layout halaman kalender admin/siswa.
 */
export function CalendarSkeleton() {
  return (
    <div className={styles.calendarLayout}>
      <div className={styles.card}>
        <div className={styles.calendarNav}>
          <Skeleton className={styles.calendarNavBtn} />
          <Skeleton className={styles.calendarNavTitle} />
          <Skeleton className={styles.calendarNavBtn} />
        </div>
        <div className={styles.calendarWeekdays}>
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className={styles.calendarWeekday} />
          ))}
        </div>
        <div className={styles.calendarGrid}>
          {Array.from({ length: 35 }).map((_, i) => (
            <Skeleton key={i} className={styles.calendarDay} />
          ))}
        </div>
      </div>
      <div className={styles.card}>
        <Skeleton className={styles.listTitle} />
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className={styles.agendaItem}>
            <Skeleton className={styles.agendaDot} />
            <div className={styles.listText}>
              <Skeleton className={styles.listBody} />
              <Skeleton className={styles.listMeta} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── Kompatibilitas: ekspor lama tetap tersedia ─────────────────── */

/** Skeleton kartu tunggal (judul, nilai, deskripsi). */
export function CardSkeleton() {
  return (
    <div className={styles.card}>
      <Skeleton className={styles.statLabel} />
      <Skeleton className={styles.statValue} />
      <Skeleton className={styles.statHint} />
    </div>
  );
}

/** Skeleton satu baris tabel dengan N kolom. */
export function TableRowSkeleton({ cols = 4 }: { cols?: number }) {
  return (
    <div className={styles.tableRow}>
      {Array.from({ length: cols }).map((_, i) => (
        <Skeleton key={i} className={styles.tableCell} />
      ))}
    </div>
  );
}
