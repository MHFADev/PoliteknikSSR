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
//     • Periode PKL (tanggal mulai & selesai)
//     • QR Expiry (number, jam)
//     • Batas Waktu Hadir (number, jam)
//     • Default Radius (number, meter)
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
import {
  Save,
  Spinner as Loader2,
  CircleCheck as CheckCircle2,
  CircleWarning as AlertCircle,
  Settings,
  FileText,
  Clock,
  Bug,
} from "@coolicons/react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { getSettings, updateSettings } from "@/actions/profile";
import { getCurrentPembimbingSettings, saveMentorSettings } from "@/actions/mentor-settings";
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

  // Mentor-specific settings (entry_time, late_time, work_days)
  const [mentorEntryTime, setMentorEntryTime] = useState("07:00");
  const [mentorLateTime, setMentorLateTime] = useState("08:00");
  const [mentorWorkDays, setMentorWorkDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [mentorSaving, setMentorSaving] = useState(false);
  const [mentorMsg, setMentorMsg] = useState<string | null>(null);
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
        setSettings(data);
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
    if (role === "pembimbing") {
      getCurrentPembimbingSettings().then((data) => {
        if (data) {
          setMentorEntryTime(data.entryTime);
          setMentorLateTime(data.lateTime);
          const wd = Array.isArray(data.workDays)
            ? (data.workDays.filter((n: any) => typeof n === "number") as number[])
            : [1, 2, 3, 4, 5];
          setMentorWorkDays(wd);
        }
      });
    }
  }, [fetchSettings, role]);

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
   * @param key   - Nama field settings
   * @param label - Label yang ditampilkan
   * @param desc  - Deskripsi opsional di bawah label
   */
  const ToggleSwitch = ({ key: settingKey, label, desc }: { key: string; label: string; desc?: string }) => (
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
        <Loader2 className="h-8 w-8 animate-spin text-sky" />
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
                <Settings className="h-5 w-5 text-sky" />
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

            <ToggleSwitch key="notifications" label="Notifikasi Aplikasi" desc="Terima notifikasi dari aplikasi" />
            <ToggleSwitch key="compactMode" label="Mode Ringkas" desc="Tampilkan informasi secara lebih ringkas" />
            <ToggleSwitch key="dailyReminder" label="Pengingat Harian" desc="Dapatkan pengingat untuk mengisi kegiatan harian" />
          </Card>

          <Card variant="skylearn">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <FileText className="h-5 w-5 text-sky" />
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
                <Settings className="h-5 w-5 text-sky" />
                <span>Notifikasi</span>
              </div>
            </div>
            <p className={styles.formSectionDesc}>
              Atur notifikasi yang ingin kamu terima.
            </p>

            <ToggleSwitch
              key="notifyNewLeaveRequest"
              label="Notifikasi Pengajuan Izin Baru"
              desc="Dapatkan notifikasi saat siswa mengajukan izin baru"
            />
            <ToggleSwitch
              key="notifyNewLogbook"
              label="Notifikasi Kegiatan Harian Baru"
              desc="Dapatkan notifikasi saat siswa mengisi kegiatan harian"
            />
            <ToggleSwitch
              key="notifications"
              label="Notifikasi Email"
              desc="Terima notifikasi melalui email"
            />
          </Card>

          {/* Tampilan */}
          <Card variant="skylearn">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Settings className="h-5 w-5 text-sky" />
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

          {/* Jam Presensi — khusus pembimbing */}
          <Card variant="skylearn" data-tour="pembimbing-jam-presensi">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Clock className="h-5 w-5 text-sky" />
                <span>Jam Presensi</span>
              </div>
            </div>
            <p className={styles.formSectionDesc}>
              Atur jam masuk dan batas telat untuk siswa bimbinganmu. Siswa yang memilihmu sebagai pembimbing akan mengikuti pengaturan ini.
            </p>

            {mentorMsg && (
              <div className={mentorMsg.includes("Gagal") ? styles.errorMsg : styles.successMsg}>
                {mentorMsg.includes("Gagal") ? <AlertCircle className="h-5 w-5 shrink-0" /> : <CheckCircle2 className="h-5 w-5 shrink-0" />}
                <span>{mentorMsg}</span>
              </div>
            )}

            <div className={styles.formField}>
              <label className={styles.formLabel} htmlFor="mentorEntryTime">
                Jam Masuk
              </label>
              <input
                id="mentorEntryTime"
                type="time"
                className={styles.dateInput}
                value={mentorEntryTime}
                onChange={(e) => setMentorEntryTime(e.target.value)}
              />
              <div className={styles.toggleDesc}>
                Jam resmi masuk PKL untuk siswa bimbinganmu. Siswa yang scan sebelum jam ini dianggap &ldquo;Hadir&rdquo;.
              </div>
            </div>

            <div className={styles.formField}>
              <label className={styles.formLabel} htmlFor="mentorLateTime">
                Jam Batas Telat
              </label>
              <input
                id="mentorLateTime"
                type="time"
                className={styles.dateInput}
                value={mentorLateTime}
                onChange={(e) => setMentorLateTime(e.target.value)}
              />
              <div className={styles.toggleDesc}>
                Siswa yang scan setelah jam ini dianggap &ldquo;Telat&rdquo;. Default: 08:00.
              </div>
            </div>

            <div className={styles.formField}>
              <label className={styles.formLabel}>Hari Masuk PKL</label>
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                {[
                  { v: 1, l: "Sen" },
                  { v: 2, l: "Sel" },
                  { v: 3, l: "Rab" },
                  { v: 4, l: "Kam" },
                  { v: 5, l: "Jum" },
                  { v: 6, l: "Sab" },
                  { v: 0, l: "Min" },
                ].map((d) => {
                  const active = mentorWorkDays.includes(d.v);
                  return (
                    <button
                      key={d.v}
                      type="button"
                      onClick={() => {
                        setMentorWorkDays((prev) =>
                          active ? prev.filter((x) => x !== d.v) : [...prev, d.v].sort()
                        );
                      }}
                      style={{
                        padding: "0.5rem 0.875rem",
                        borderRadius: "0.625rem",
                        border: active ? "1px solid #0EA5E9" : "1px solid #d1d5db",
                        background: active ? "#0EA5E9" : "#ffffff",
                        color: active ? "#ffffff" : "#475569",
                        fontWeight: 600,
                        fontSize: "0.85rem",
                        cursor: "pointer",
                        transition: "all 0.15s",
                      }}
                    >
                      {d.l}
                    </button>
                  );
                })}
              </div>
              <div className={styles.toggleDesc}>
                Pilih hari siswa boleh absen. Siswa tidak akan bisa scan QR di luar hari yang dipilih.
              </div>
            </div>

            <div style={{ marginTop: "0.75rem" }}>
              <Button
                variant="primary"
                size="sm"
                isLoading={mentorSaving}
                onClick={async () => {
                  setMentorSaving(true);
                  setMentorMsg(null);
                  const result = await saveMentorSettings(mentorEntryTime, mentorLateTime, mentorWorkDays);
                  if (result.error) setMentorMsg(result.error);
                  else setMentorMsg("Pengaturan presensi berhasil disimpan!");
                  setTimeout(() => setMentorMsg(null), 3000);
                  setMentorSaving(false);
                }}
              >
                <Save className="h-4 w-4" />
                Simpan Presensi
              </Button>
            </div>
          </Card>
        </>
      )}

      {/* ================================================================
          SETTINGS: Admin
          ================================================================ */}
      {role === "admin" && (
        <>
          {/* Periode PKL */}
          <Card variant="skylearn">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Settings className="h-5 w-5 text-sky" />
                <span>Periode PKL</span>
              </div>
            </div>
            <p className={styles.formSectionDesc}>
              Atur tanggal mulai dan selesai periode Praktek Kerja Lapangan.
            </p>

            {/* Tanggal Mulai */}
            <div className={styles.formField}>
              <label className={styles.formLabel} htmlFor="pklStartDate">
                Tanggal Mulai
              </label>
              <input
                id="pklStartDate"
                type="date"
                className={styles.dateInput}
                value={settings.pklStartDate || ""}
                onChange={(e) => handleChange("pklStartDate", e.target.value)}
              />
            </div>

            {/* Tanggal Selesai */}
            <div className={styles.formField}>
              <label className={styles.formLabel} htmlFor="pklEndDate">
                Tanggal Selesai
              </label>
              <input
                id="pklEndDate"
                type="date"
                className={styles.dateInput}
                value={settings.pklEndDate || ""}
                onChange={(e) => handleChange("pklEndDate", e.target.value)}
              />
            </div>
          </Card>

          {/* Presensi */}
          <Card variant="skylearn" data-tour="admin-presensi-settings">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Settings className="h-5 w-5 text-sky" />
                <span>Presensi</span>
              </div>
            </div>
            <p className={styles.formSectionDesc}>
              Atur konfigurasi presensi QR code.
            </p>

            {/* QR Expiry */}
            <div className={styles.formField}>
              <label className={styles.formLabel} htmlFor="qrExpiryHours">
                QR Expiry (jam)
              </label>
              <input
                id="qrExpiryHours"
                type="number"
                className={styles.numberInput}
                value={settings.qrExpiryHours || 12}
                onChange={(e) => handleChange("qrExpiryHours", Number(e.target.value))}
                min={1}
                max={24}
              />
              <div className={styles.toggleDesc}>Berapa lama QR code berlaku sebelum kadaluarsa.</div>
            </div>
          </Card>

          {/* Lokasi */}
          <Card variant="skylearn">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Settings className="h-5 w-5 text-sky" />
                <span>Lokasi</span>
              </div>
            </div>
            <p className={styles.formSectionDesc}>
              Atur radius default untuk verifikasi lokasi presensi.
            </p>

            {/* Default Radius */}
            <div className={styles.formField}>
              <label className={styles.formLabel} htmlFor="defaultLocationRadius">
                Default Radius (meter)
              </label>
              <input
                id="defaultLocationRadius"
                type="number"
                className={styles.numberInput}
                value={settings.defaultLocationRadius || 100}
                onChange={(e) => handleChange("defaultLocationRadius", Number(e.target.value))}
                min={10}
                max={1000}
              />
              <div className={styles.toggleDesc}>
                Radius geofence default saat menambah lokasi baru. Default: 100 meter.
              </div>
            </div>
          </Card>

          {/* Notifikasi */}
          <Card variant="skylearn">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Settings className="h-5 w-5 text-sky" />
                <span>Notifikasi</span>
              </div>
            </div>
            <p className={styles.formSectionDesc}>
              Atur notifikasi sistem untuk pengguna.
            </p>

            <ToggleSwitch key="notifications" label="Notifikasi Sistem" desc="Kirim notifikasi sistem ke semua pengguna" />
          </Card>

          {/* 🔥 Theme toggle: Terang / Gelap - untuk admin */}
          <Card variant="skylearn">
            <div className={styles.formSectionTitle}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Settings className="h-5 w-5 text-sky" />
                <span>Tema Tampilan</span>
              </div>
            </div>
            <p className={styles.formSectionDesc}>
              Pilih tema tampilan aplikasi untuk seluruh pengguna.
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
