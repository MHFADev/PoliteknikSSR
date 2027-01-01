"use client";

// ============================================================
// SettingsForm — Formulir pengaturan untuk semua role
// ============================================================
// Komponen ini menampilkan formulir pengaturan yang berbeda-beda
// tergantung role user:
//
// - Siswa:
//     • Notifikasi Aplikasi (toggle)
//     • Mode Ringkas / Compact Mode (toggle)
//     • Pengingat Harian (toggle)
//     • Tema Terang/Gelap (toggle)
//
// - Pembimbing:
//     • Notifikasi Pengajuan Izin Baru (toggle)
//     • Notifikasi Kegiatan Harian Baru (toggle)
//     • Tampilan Default (select: Ringkas/Lengkap)
//     • Item per Halaman (select: 10/25/50)
//     • Notifikasi Email (toggle)
//     • Tema Terang/Gelap (toggle)
//
// - Admin:
//     • Tautan Presensi & Lokasi GPS (jadwal/QR/radius diatur di sana,
//       satu sumber kebenaran — jangan tambah form duplikat di sini)
//     • Notifikasi Sistem (toggle)
//     • Tema Terang/Gelap (toggle)
//
// Cara pakai:
//   <SettingsForm role="siswa" />
//
// State management:
// - settings: object berisi semua preferensi (dari getSettings action)
// - saving: status menyimpan
// - success/error: notifikasi
// ============================================================

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Save,
  Spinner as Loader2,
  CircleCheck as CheckCircle2,
  CircleWarning as AlertCircle,
  Settings,
  FileText,
  MapPin,
  Bug,
} from "@coolicons/react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { getSettings, updateSettings } from "@/actions/profile";
import { StudentDocuments } from "@/components/StudentDocuments";
import { useTheme } from "@/components/ThemeProvider";
import { ReportDialog } from "@/components/ReportDialog";
import styles from "@/styles/components/profile/Settings.module.css";

// ----------------------------------------------------------
// Tipe Props
// ----------------------------------------------------------

interface SettingsFormProps {
  /** Role user yang menentukan field mana yang ditampilkan */
  role: "siswa" | "pembimbing" | "admin" | "owner" | "root";
}

/**
 * SettingsForm — Formulir pengaturan berbasis role
 * @param role - Role user: "siswa" | "pembimbing" | "admin"
 */
export function SettingsForm({ role }: SettingsFormProps) {
  // ----------------------------------------------------------
  // Hooks
  // ----------------------------------------------------------
  const { setTheme } = useTheme(); // Untuk terapkan tema secara instan

  // ----------------------------------------------------------
  // State
  // ----------------------------------------------------------
  const [settings, setSettings] = useState<Record<string, any>>({}); // Semua nilai pengaturan
  const [loading, setLoading] = useState(true);                       // Status loading awal
  const [saving, setSaving] = useState(false);                        // Status menyimpan
  const [success, setSuccess] = useState<string | null>(null);        // Pesan sukses
  const [error, setError] = useState<string | null>(null);            // Pesan error

  const [reportOpen, setReportOpen] = useState(false);

  // ----------------------------------------------------------
  // Fetch data settings saat komponen dimount
  // ----------------------------------------------------------
  const fetchSettings = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // Panggil server action getSettings untuk mendapatkan preferensi user
      const data = await getSettings();
      if (data) {
        // Tema yang benar-benar terpasang di perangkat (localStorage)
        // menang atas nilai server: toggle menerapkan tema seketika,
        // jadi bila user keluar tanpa Simpan, label harus tetap sama
        // dengan tampilan, bukan balik ke nilai server lama.
        const appliedTheme = localStorage.getItem("theme");
        setSettings(
          appliedTheme === "dark" || appliedTheme === "light"
            ? { ...data, theme: appliedTheme }
            : data
        );
      } else {
        setError("Gagal memuat pengaturan. Silakan refresh halaman.");
      }
    } catch (err) {
      console.error("Error fetching settings:", err);
      setError("Terjadi kesalahan saat memuat pengaturan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  // ----------------------------------------------------------
  // Handler
  // ----------------------------------------------------------

  /**
   * handleToggle — Toggle boolean setting on/off
   * Menerima key settings dan membalik nilainya.
   *
   * @param key - Nama field settings yang akan di-toggle
   */
  const handleToggle = (key: string) => {
    setSettings((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  /**
   * handleChange — Update nilai settings dari input (text, number, date, select)
   * Jika key "theme", terapkan tema secara instan via ThemeProvider + localStorage.
   *
   * @param key - Nama field settings
   * @param value - Nilai baru
   */
  const handleChange = (key: string, value: any) => {
    setSettings((prev) => ({
      ...prev,
      [key]: value,
    }));
    // 🔥 Terapkan tema secara instan (tanpa perlu simpan dulu)
    if (key === "theme") {
      setTheme(value as "light" | "dark");
    }
  };

  /**
   * handleSave — Simpan semua pengaturan ke server
   * Memanggil server action updateSettings.
   */
  const handleSave = async () => {
    try {
      setSaving(true);
      setError(null);
      setSuccess(null);

      // Panggil server action untuk menyimpan settings
      const result = await updateSettings(settings);

      if (result.success) {
        setSuccess("Pengaturan berhasil disimpan!");
      } else {
        setError(result.error || "Gagal menyimpan pengaturan.");
      }
    } catch (err) {
      console.error("Error saving settings:", err);
      setError("Terjadi kesalahan saat menyimpan pengaturan.");
    } finally {
      setSaving(false);
    }
  };

  // ----------------------------------------------------------
  // Helper: render toggle switch
  // ----------------------------------------------------------

  /**
   * ToggleSwitch — Komponen toggle on/off internal
   * Menggunakan div + button pattern, tanpa dependensi tambahan.
   *
   * @param settingKey - Nama field settings
   * @param label - Label yang ditampilkan
   * @param desc  - Deskripsi opsional di bawah label
   */
  const ToggleSwitch = ({ settingKey, label, desc }: { settingKey: string; label: string; desc?: string }) => (
    <div className={styles.toggleRow}>
      <div>
        <div className={styles.toggleLabel}>{label}</div>
        {desc && <div className={styles.toggleDesc}>{desc}</div>}
      </div>
      <button
        type="button"
        onClick={() => handleToggle(settingKey)}
        className={`${styles.toggleSwitch} ${settings[settingKey] ? styles.toggleActive : styles.toggleInactive}`}
        aria-label={label}
        aria-pressed={settings[settingKey] || false}
      >
        <span
          className={`${styles.toggleKnob} ${settings[settingKey] ? styles.toggleKnobActive : styles.toggleKnobInactive}`}
        />
      </button>
    </div>
  );

  // ----------------------------------------------------------
  // Render: Loading state
  // ----------------------------------------------------------
  if (loading) {
    return (
      <div className={styles.loadingContainer}>
        <Loader2 className="h-8 w-8 animate-spin text-[#2563eb]" />
        <p>Memuat pengaturan...</p>
      </div>
    );
  }

  // ----------------------------------------------------------
  // Render: Form pengaturan
  // ----------------------------------------------------------
  return (
    <div className={styles.pageContainer}>
      {/* Notifikasi sukses */}
      {success && (
        <div className={styles.successMsg}>
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Notifikasi error */}
      {error && (
        <div className={styles.errorMsg}>
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* ================================================================
          SETTINGS: Siswa
          ================================================================ */}
      {role === "siswa" && (
        <>
          {/* Preferensi Tampilan */}
          <Card variant="skylearn">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Settings className="h-5 w-5 text-[#2563eb]" />
                <span>Preferensi Tampilan</span>
              </div>
            </div>
            <p className={styles.formSectionDesc}>
              Atur tampilan dan notifikasi sesuai keinginan kamu.
            </p>

            {/* Theme toggle: Terang / Gelap */}
            <div className={styles.toggleRow}>
              <div>
                <div className={styles.toggleLabel}>Tema Tampilan</div>
                <div className={styles.toggleDesc}>
                  {settings.theme === "dark" ? "Gelap" : "Terang"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleChange("theme", settings.theme === "dark" ? "light" : "dark")}
                className={`${styles.toggleSwitch} ${settings.theme === "dark" ? styles.toggleActive : styles.toggleInactive}`}
                aria-label="Toggle tema"
                aria-pressed={settings.theme === "dark"}
              >
                <span
                  className={`${styles.toggleKnob} ${settings.theme === "dark" ? styles.toggleKnobActive : styles.toggleKnobInactive}`}
                />
              </button>
            </div>

            <ToggleSwitch settingKey="notifications" label="Notifikasi Aplikasi" desc="Terima notifikasi dari aplikasi" />
            <ToggleSwitch settingKey="compactMode" label="Mode Ringkas" desc="Tampilkan informasi secara lebih ringkas" />
            <ToggleSwitch settingKey="dailyReminder" label="Pengingat Harian" desc="Dapatkan pengingat untuk mengisi kegiatan harian" />
          </Card>

          <Card variant="skylearn">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <FileText className="h-5 w-5 text-[#2563eb]" />
                <span>Dokumen Saya</span>
              </div>
            </div>
            <p className={styles.formSectionDesc}>
              Sertifikat PKL dan rekap nilai yang dikirim oleh admin.
              Klik Lihat untuk preview, Download untuk menyimpan ke perangkat.
            </p>
            <StudentDocuments />
          </Card>
        </>
      )}

      {/* ================================================================
          SETTINGS: Pembimbing
          ================================================================ */}
      {role === "pembimbing" && (
        <>
          {/* Notifikasi */}
          <Card variant="skylearn">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Settings className="h-5 w-5 text-[#2563eb]" />
                <span>Notifikasi</span>
              </div>
            </div>
            <p className={styles.formSectionDesc}>
              Atur notifikasi yang ingin kamu terima.
            </p>

            <ToggleSwitch
              settingKey="notifyNewLeaveRequest"
              label="Notifikasi Pengajuan Izin Baru"
              desc="Dapatkan notifikasi saat siswa mengajukan izin baru"
            />
            <ToggleSwitch
              settingKey="notifyNewLogbook"
              label="Notifikasi Kegiatan Harian Baru"
              desc="Dapatkan notifikasi saat siswa mengisi kegiatan harian"
            />
            <ToggleSwitch
              settingKey="notifications"
              label="Notifikasi Email"
              desc="Terima notifikasi melalui email"
            />
          </Card>

          {/* Tampilan */}
          <Card variant="skylearn">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Settings className="h-5 w-5 text-[#2563eb]" />
                <span>Tampilan</span>
              </div>
            </div>
            <p className={styles.formSectionDesc}>
              Sesuaikan tampilan daftar siswa dan kegiatan harian.
            </p>

            {/* 🔥 Theme toggle: Terang / Gelap - untuk pembimbing */}
            <div className={styles.toggleRow}>
              <div>
                <div className={styles.toggleLabel}>Tema Tampilan</div>
                <div className={styles.toggleDesc}>
                  {settings.theme === "dark" ? "Gelap" : "Terang"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleChange("theme", settings.theme === "dark" ? "light" : "dark")}
                className={`${styles.toggleSwitch} ${settings.theme === "dark" ? styles.toggleActive : styles.toggleInactive}`}
                aria-label="Toggle tema"
                aria-pressed={settings.theme === "dark"}
              >
                <span
                  className={`${styles.toggleKnob} ${settings.theme === "dark" ? styles.toggleKnobActive : styles.toggleKnobInactive}`}
                />
              </button>
            </div>

            {/* Tampilan Default */}
            <div className={styles.formField}>
              <label className={styles.formLabel} htmlFor="defaultView">
                Tampilan Default
              </label>
              <select
                id="defaultView"
                className={styles.selectInput}
                value={settings.defaultView || "ringkas"}
                onChange={(e) => handleChange("defaultView", e.target.value)}
              >
                <option value="ringkas">Ringkas</option>
                <option value="lengkap">Lengkap</option>
              </select>
            </div>

            {/* Item per Halaman */}
            <div className={styles.formField}>
              <label className={styles.formLabel} htmlFor="itemsPerPage">
                Item per Halaman
              </label>
              <select
                id="itemsPerPage"
                className={styles.selectInput}
                value={settings.itemsPerPage || 10}
                onChange={(e) => handleChange("itemsPerPage", Number(e.target.value))}
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
            </div>
          </Card>

          {/* Jadwal presensi: satu sumber kebenaran global di Lokasi GPS
              (admin/owner). Pembimbing tidak lagi punya jadwal sendiri
              yang bertabrakan dengan penentuan status presensi. */}
          <Card variant="skylearn">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <MapPin className="h-5 w-5 text-[#2563eb]" />
                <span>Jadwal Presensi</span>
              </div>
            </div>
            <p className={styles.formSectionDesc}>
              Jam masuk, batas terlambat, dan hari aktif PKL diatur terpusat
              oleh admin/owner di halaman Lokasi GPS dan berlaku sama untuk
              semua siswa, termasuk bimbinganmu.
            </p>
          </Card>
        </>
      )}

      {/* ================================================================
          SETTINGS: Admin
          ================================================================ */}
      {role === "admin" && (
        <>
          {/* Presensi & lokasi: SATU rumah resmi di halaman Lokasi GPS.
              Kartu duplikat Periode/QR Expiry/Default Radius di sini
              dihapus (2026-12-23) — nilai QR yang berlaku tetap yang di
              app_settings, radius diatur per titik di peta. */}
          <Card variant="skylearn">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <MapPin className="h-5 w-5 text-[#2563eb]" />
                <span>Presensi &amp; Lokasi GPS</span>
              </div>
            </div>
            <p className={styles.formSectionDesc}>
              Titik lokasi, radius, jadwal masuk, durasi QR, dan ambang
              akurasi GPS diatur di satu tempat:{" "}
              <Link href="/dashboard/admin/lokasi" style={{ fontWeight: 600, textDecoration: "underline" }}>
                Lokasi GPS
              </Link>
              .
            </p>
          </Card>

          {/* Notifikasi */}
          <Card variant="skylearn">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Settings className="h-5 w-5 text-[#2563eb]" />
                <span>Notifikasi</span>
              </div>
            </div>
            <p className={styles.formSectionDesc}>
              Atur notifikasi sistem untuk pengguna.
            </p>

            <ToggleSwitch settingKey="notifications" label="Notifikasi Sistem" desc="Kirim notifikasi sistem ke semua pengguna" />
          </Card>

          {/* 🔥 Theme toggle: Terang / Gelap - untuk admin */}
          <Card variant="skylearn">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Settings className="h-5 w-5 text-[#2563eb]" />
                <span>Tema Tampilan</span>
              </div>
            </div>
            <p className={styles.formSectionDesc}>
              Pilih tema tampilan untuk akunmu sendiri.
            </p>

            <div className={styles.toggleRow}>
              <div>
                <div className={styles.toggleLabel}>Tema</div>
                <div className={styles.toggleDesc}>
                  {settings.theme === "dark" ? "Gelap" : "Terang"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleChange("theme", settings.theme === "dark" ? "light" : "dark")}
                className={`${styles.toggleSwitch} ${settings.theme === "dark" ? styles.toggleActive : styles.toggleInactive}`}
                aria-label="Toggle tema"
                aria-pressed={settings.theme === "dark"}
              >
                <span
                  className={`${styles.toggleKnob} ${settings.theme === "dark" ? styles.toggleKnobActive : styles.toggleKnobInactive}`}
                />
              </button>
            </div>
          </Card>
        </>
      )}

      {/* Tombol simpan — muncul di semua role */}
      <div className={styles.formActions}>
        <Button
          variant="primary"
          size="md"
          isLoading={saving}
          onClick={handleSave}
        >
          <Save className="h-4 w-4" />
          Simpan Pengaturan
        </Button>
        <Button
          variant="outline"
          size="md"
          onClick={() => setReportOpen(true)}
          style={{ marginLeft: 8, borderColor: "#EF4444", color: "#EF4444" }}
        >
          <Bug className="h-4 w-4" />
          Lapor
        </Button>
      </div>
      <ReportDialog open={reportOpen} onClose={() => setReportOpen(false)} />
    </div>
  );
}
