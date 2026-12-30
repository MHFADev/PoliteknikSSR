"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Spinner as Loader2,
  ShieldCheck,
  QrCode,
  Upload,
  ChartBarVertical as Chart,
  Mail,
  Lock,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
} from "@coolicons/react";
import { signInWithPassword, requestPasswordReset } from "./actions";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { PasswordEye } from "@/components/ui/PasswordEye";
import styles from "@/styles/pages/Login.module.css";
import { safeInternalPath } from "@/lib/attendance-rules";

const HERO_SLIDES = [
  { src: "/hero/1.jpg", alt: "Politeknik SSR" },
];

export default function LoginPage() {
  const router = useRouter();
  // Query dibaca di effect, bukan useSearchParams+Suspense, supaya
  // form tetap ter-render di server dan terlihat tanpa JavaScript.
  const [redirectTo, setRedirectTo] = useState("/");
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setRedirectTo(safeInternalPath(params.get("redirectedFrom"), "/"));
    setSessionNotice(
      params.get("reason") === "session-ended"
        ? "Sesi kamu sudah berakhir atau dikeluarkan oleh admin. Silakan masuk lagi."
        : params.get("blocked") === "true"
          ? "Akun kamu telah diblokir oleh admin."
          : null
    );
  }, []);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  const [dbMode, setDbMode] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/me").then((r) => r.json()).then((d) => setDbMode(d.mode)).catch(() => {});
  }, []);

  const [currentSlide, setCurrentSlide] = useState(0);
  const hasMultipleSlides = HERO_SLIDES.length > 1;
  const [imageErrors, setImageErrors] = useState<Record<number, boolean>>({});

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const goToSlide = useCallback((idx: number) => {
    setCurrentSlide(idx);
  }, []);

  const prevSlide = useCallback(() => {
    setCurrentSlide((prev) =>
      prev === 0 ? HERO_SLIDES.length - 1 : prev - 1
    );
  }, []);

  const nextSlide = useCallback(() => {
    setCurrentSlide((prev) => (prev + 1) % HERO_SLIDES.length);
  }, []);

  function handleImageError(idx: number) {
    setImageErrors((prev) => ({ ...prev, [idx]: true }));
  }

  const hasAnyImage = HERO_SLIDES.some((_, i) => !imageErrors[i]); /* unused — keep for carousel reactivation */

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    const result = await signInWithPassword(username, password);
    if (result.error) {
      setError(result.error);
      setIsSubmitting(false);
      return;
    }

    router.replace((result as any).redirectTo || redirectTo);
    router.refresh();
  }


  return (
    <>
    <main className={styles.main}>
      {/* ═══ Hero Panel (Left) ════════════════════════════ */}
      <div className={styles.heroSection}>
        {/* Decorative orbs */}
        <div className={`${styles.heroOrb} ${styles.heroOrb1}`} />
        <div className={`${styles.heroOrb} ${styles.heroOrb2}`} />

        {/* Image Carousel */}
        <div className={styles.heroCarousel}>
          {HERO_SLIDES.map((slide, idx) => (
            <div
              key={idx}
              className={`${styles.heroSlide} ${idx === currentSlide ? styles.heroSlideActive : ""}`}
            >
              {!imageErrors[idx] ? (
                <Image
                  src={slide.src}
                  alt={slide.alt}
                  fill
                  className={styles.heroSlideImg}
                  onError={() => handleImageError(idx)}
                  priority={idx === 0}
                  sizes="48vw"
                />
              ) : (
                <div className={styles.heroSlideFallback} />
              )}
            </div>
          ))}
          <div className={styles.heroCarouselOverlay} />

          {/* Carousel Controls */}
          <div className={styles.heroCarouselControls}>
            {hasMultipleSlides && (
              <>
                <button type="button" onClick={prevSlide} className={styles.heroCarouselBtn} aria-label="Sebelumnya">
                  <ChevronLeft />
                </button>
                <button type="button" onClick={nextSlide} className={styles.heroCarouselBtn} aria-label="Selanjutnya">
                  <ChevronRight />
                </button>
              </>
            )}
          </div>

          {/* Dots */}
          {hasMultipleSlides && (
            <div className={styles.heroDots}>
              {HERO_SLIDES.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => goToSlide(idx)}
                  className={`${styles.heroDot} ${idx === currentSlide ? styles.heroDotActive : ""}`}
                  aria-label={`Slide ${idx + 1}`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Content over carousel */}
        <div className={styles.heroContent}>
          <div className={styles.heroLogo}>
            <Image
              src="/logo.png"
              alt="Politeknik SSR"
              width={210}
              height={81}
              priority
            />
          </div>
        </div>
        <div className={styles.heroBottom}>
          <div className={styles.heroAccentBar} />
          <h2 className={styles.heroTitle}>
            Sistem Informasi{" "}
            <span className={styles.heroTitleAccent}>PKL</span>
          </h2>
          <p className={styles.heroDesc}>
            Platform digital untuk memantau kehadiran, kegiatan harian,
            upload tugas &amp; jurnal, dan pengajuan izin siswa PKL secara
            real-time.
          </p>
          <div className={styles.heroFeatures}>
            <div className={styles.heroFeature}>
              <div className={styles.heroFeatureIcon}>
                <QrCode />
              </div>
              <span>Presensi QR + GPS</span>
            </div>
            <div className={styles.heroFeature}>
              <div className={styles.heroFeatureIcon}>
                <Upload />
              </div>
              <span>Upload Tugas &amp; Jurnal</span>
            </div>
            <div className={styles.heroFeature}>
              <div className={styles.heroFeatureIcon}>
                <Chart />
              </div>
              <span>Laporan Real-time</span>
            </div>
          </div>
        </div>

        {/* Glass Divider */}
        <div className={styles.glassDivider}>
          <div className={styles.glassDividerInner} />
        </div>
      </div>

      {/* ═══ Form Panel (Right) ═══════════════════════════ */}
      <div className={styles.formSection}>
        {/* Subtle background decoration */}
        <div className={styles.formBgDecoration}>
          <div className={styles.formBgGrid} />
          <div className={styles.formBgGlow} />
          <div className={styles.formBgGlow2} />
        </div>

        <div className={styles.formCard}>
          <div className={styles.formContainer}>
            {/* Accent line */}
            <div className={styles.formAccentLine} />
            {dbMode === "setup" && (
              <div role="alert" style={{ background: "#fef3c7", color: "#92400e", border: "1px solid #f59e0b", borderRadius: 12, padding: "12px 14px", fontSize: 14, lineHeight: 1.5, marginBottom: 16 }}>
                <strong>Database belum terhubung.</strong> Isi <code>DATABASE_URL</code> (connection string Neon) di environment server, jalankan <code>db/neon-schema.sql</code> di Neon, lalu restart aplikasi. Untuk mencoba UI tanpa database, set <code>PKL_DEMO_MODE=1</code>.
              </div>
            )}
            {dbMode === "demo" && (
              <div role="status" style={{ background: "#dbeafe", color: "#1e40af", border: "1px solid #3b82f6", borderRadius: 12, padding: "12px 14px", fontSize: 14, lineHeight: 1.5, marginBottom: 16 }}>
                Mode demo: login <code>siswa@demo.local</code> / <code>admin@demo.local</code> (password <code>demo1234</code>). Data contoh, hilang saat restart.
              </div>
            )}

            {/* Mobile logo */}
            <div className={styles.formLogoMobile}>
              <Image
                src="/logo.png"
                alt="Politeknik SSR"
                width={210}
                height={81}
                priority
              />
            </div>

            <div className={styles.formHeader}>
              <h1 className={styles.formTitle}>KEGIATAN PKL DI POLITEKNIK SSR DAN SSR BIZTECH</h1>
              <p className={styles.formSubtitle}>
                Silakan masuk ke akun anda
              </p>
            </div>

            {sessionNotice && !forgotMode && (
              <motion.p initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} className={styles.errorBox} role="alert">
                {sessionNotice}
              </motion.p>
            )}

            {forgotMode ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError(null);
                  setResetMsg(null);
                  setIsSubmitting(true);
                  const result = await requestPasswordReset(resetEmail);
                  if (result.error) {
                    setError(result.error);
                  } else {
                    setResetMsg(result.message || "Cek email Anda untuk link reset password.");
                  }
                  setIsSubmitting(false);
                }}
                className={styles.form}
              >
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="resetEmail">Email</label>
                  <div className={styles.inputWrapper}>
                    <Mail className={styles.inputIcon} />
                    <input
                      id="resetEmail" name="email" autoComplete="email" inputMode="email"
                      type="email" required value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="nama@sekolah.ac.id"
                      className={`${styles.input} ${styles.inputWithIcon} ${error ? styles.inputError : styles.inputNormal}`}
                    />
                  </div>
                </div>

                <button type="button" onClick={() => { setForgotMode(false); setError(null); setResetMsg(null); }} className={styles.forgotLink}>
                  Kembali ke login
                </button>

                {error && (
                  <motion.p initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} className={styles.errorBox} role="alert">
                    {error}
                  </motion.p>
                )}
                {resetMsg && (
                  <motion.p initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} className={styles.successBox}>
                    {resetMsg}
                  </motion.p>
                )}

                <button type="submit" className={styles.submitBtn} disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className={styles.btnSpinner} /> : <ArrowRight className={styles.btnIcon} />}
                  <span>Kirim Link Reset</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleSubmit} className={styles.form}>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="username">Username / Email</label>
                  <div className={styles.inputWrapper}>
                    <Mail className={styles.inputIcon} />
                    <input
                      id="username" name="username" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false}
                      type="text" required value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="nama@sekolah.ac.id"
                      className={`${styles.input} ${styles.inputWithIcon} ${error ? styles.inputError : styles.inputNormal}`}
                    />
                  </div>
                </div>

                <div className={styles.field}>
                  <label className={styles.label} htmlFor="password">Kata Sandi</label>
                  <div className={styles.inputWrapper}>
                    <Lock className={styles.inputIcon} />
                    <input
                      id="password" name="password" autoComplete="current-password"
                      type={showPassword ? "text" : "password"} required value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className={`${styles.input} ${styles.inputWithIcon} ${styles.inputPassword} ${error ? styles.inputError : styles.inputNormal}`}
                    />
                    <button type="button" onClick={() => setShowPassword(!showPassword)} className={styles.toggleBtn} aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"} aria-pressed={showPassword}>
                      <PasswordEye show={showPassword} />
                    </button>
                  </div>
                </div>

                <button type="button" onClick={() => { setForgotMode(true); setError(null); }} className={styles.forgotLink}>
                  Lupa kata sandi?
                </button>

                {error && (
                  <motion.p initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} className={styles.errorBox} role="alert">
                    {error}
                  </motion.p>
                )}

                <button type="submit" className={styles.submitBtn} disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className={styles.btnSpinner} /> : <ArrowRight className={styles.btnIcon} />}
                  <span>Masuk</span>
                </button>

                <div style={{ display: "flex", alignItems: "center", gap: "12px", margin: "16px 0" }}>
                  <div style={{ flex: 1, height: "1px", background: "var(--color-outline)" }} />
                  <span style={{ fontSize: "0.75rem", color: "var(--color-ink-subtle)", fontWeight: 500 }}>atau</span>
                  <div style={{ flex: 1, height: "1px", background: "var(--color-outline)" }} />
                </div>

                <GoogleSignInButton redirectTo={redirectTo} onError={setError} />
              </form>
            )}

            <p className={styles.footerText}>
              Belum punya akun?{" "}
              <Link href="/register" className={styles.footerLink}>
                Daftar di sini
              </Link>
            </p>
            <p className={styles.footerSub}>
              Siswa dan pembimbing bisa mendaftar sendiri; akun aktif setelah disetujui admin. Admin juga bisa membuatkan akun siswa.
            </p>
          </div>
        </div>
      </div>
    </main>
    </>
  );
}
