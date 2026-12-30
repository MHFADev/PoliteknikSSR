"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence } from "framer-motion"
import {
  X,
  CircleInfo as Info,
  Github,
  QrCode,
  CalendarDays,
  Notebook,
  FileCheck,
  Download,
  ShieldCheck,
  GraduationCap,
  ArrowUpRight,
} from "@coolicons/react";
import styles from "@/styles/components/AboutButton.module.css"

const DEVELOPERS = [
  {
    name: "ZED-09",
    role: "Frontend Developer",
    github: "https://github.com/ZED-09",
    githubLabel: "github.com/ZED-09",
    avatar: "https://github.com/ZED-09.png?size=104",
  },
  {
    name: "MHFADev",
    role: "Full Stack Developer",
    github: "https://github.com/MHFADev",
    githubLabel: "github.com/MHFADev",
    avatar: "https://github.com/MHFADev.png?size=104",
  },
]

const FEATURES = [
  { icon: QrCode, label: "Presensi QR + GPS" },
  { icon: CalendarDays, label: "Kalender foto hadir" },
  { icon: Notebook, label: "Logbook harian" },
  { icon: FileCheck, label: "Izin & sakit" },
  { icon: Download, label: "Ekspor data" },
  { icon: ShieldCheck, label: "Hak akses per peran" },
]

/** Avatar GitHub realtime (github.com/<user>.png); gagal muat -> inisial. */
function DevAvatar({ name, avatar }: { name: string; avatar: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <span className={`${styles.devAvatar} ${styles.devAvatarFallback}`} aria-hidden="true">
        {name.charAt(0).toUpperCase()}
      </span>
    )
  }
  return (
    <img
      src={avatar}
      alt=""
      className={styles.devAvatar}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}

/**
 * AboutButton — trigger untuk membuka modal "Tentang Aplikasi".
 * Bukan FAB lagi; dipasang di Sidebar (desktop) & MobileNav (mobile).
 * Konten tombol bisa dikustomisasi via `children`, styling via `className`.
 */
export function AboutButton({ children, className }: { children?: React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={className}
        aria-label="Tentang Aplikasi"
        title="Tentang Aplikasi"
      >
        {children ?? (
          <>
            <Info className="h-5 w-5" />
            Tentang
          </>
        )}
      </button>

      {/* Portal ke body: nav/sidebar punya transform yang membuat
          position:fixed modal meleset dari viewport. */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && (
          <motion.div
            className={styles.overlay}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className={styles.backdrop} onClick={() => setOpen(false)} />

            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Tentang Aplikasi"
              className={styles.dialog}
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              transition={{ type: "spring", damping: 26, stiffness: 300 }}
            >
              <div className={styles.header}>
                <div className={styles.headerText}>
                  <span className={styles.headerIcon} aria-hidden="true">
                    <Info className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className={styles.title}>Tentang Aplikasi</h3>
                    <p className={styles.subtitle}>Politeknik SSR</p>
                  </div>
                </div>
                <button onClick={() => setOpen(false)} className={styles.closeBtn} aria-label="Tutup">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <span className={styles.badge}>Web Absensi PKL</span>

              <p className={styles.desc}>
                Web absensi ini dibuat untuk memudahkan proses absensi dan
                monitoring kegiatan Praktik Kerja Lapangan (PKL) secara
                digital, agar cepat, aman, dan mudah digunakan oleh semua
                pihak.
              </p>

              <ul className={styles.featureGrid} aria-label="Fitur utama">
                {FEATURES.map(({ icon: Icon, label }) => (
                  <li key={label} className={styles.featureItem}>
                    <span className={styles.featureIcon} aria-hidden="true">
                      <Icon className="h-4 w-4" />
                    </span>
                    {label}
                  </li>
                ))}
              </ul>

              <h4 className={styles.sectionTitle}>Dibangun oleh</h4>
              <div className={styles.devList}>
                {DEVELOPERS.map((dev) => (
                  <a
                    key={dev.name}
                    href={dev.github}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.devCard}
                    aria-label={`GitHub ${dev.name}, ${dev.role}`}
                  >
                    <DevAvatar name={dev.name} avatar={dev.avatar} />
                    <span className={styles.devInfo}>
                      <span className={styles.devName}>{dev.name}</span>
                      <span className={styles.devRole}>{dev.role}</span>
                      <span className={styles.devGithub}>
                        <Github className="h-4 w-4" aria-hidden="true" />
                        {dev.githubLabel}
                      </span>
                    </span>
                    <ArrowUpRight className={styles.devArrow} aria-hidden="true" />
                  </a>
                ))}
              </div>

              <div className={styles.footer}>
                <GraduationCap className={styles.footerIcon} aria-hidden="true" />
                <p className={styles.footerText}>
                  Web ini dibuat oleh anak magang dari sekolah{" "}
                  <strong>SMK PERSADA HUSADA INDONESIA</strong>, dan dibantu
                  oleh pembimbing.
                </p>
                <p className={styles.footerCopy}>
                  Politeknik SSR &copy; {new Date().getFullYear()}
                </p>
              </div>
            </motion.div>
          </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  )
}
