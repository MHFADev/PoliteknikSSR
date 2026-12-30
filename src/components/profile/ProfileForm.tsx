"use client";

// ============================================================
// ProfileForm — Formulir profil yang bisa dipakai semua role
// ============================================================
// Komponen ini menangani:
// 1. Upload & ganti foto profil (dikompres otomatis)
// 2. Mengedit Nama Lengkap, NIS/NIM, Asal Sekolah, Kelas
// 3. Mengganti password (dengan verifikasi password lama)
// 4. Menampilkan pesan sukses/error setelah operasi
//
// Alur upload avatar:
// - File dipilih user → dikompres via browser-image-compliance →
// - Upload lewat /api/upload (storage adapter server) →
// - Update avatar_url di tabel profiles via server action
//
// State management:
// - user: data user dari server (di-fetch via getProfile action)
// - formData: data form yang sedang diedit (controlled component)
// - loading: status loading saat fetch/save
// - success/error: status notifikasi
// ============================================================

import { useState, useEffect, useCallback, useRef } from "react";
import {
  User,
  Save,
  Key,
  Spinner as Loader2,
  CircleCheck as CheckCircle2,
  CircleWarning as AlertCircle,
  Camera,
} from "@coolicons/react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { getProfile, updateProfile, changePassword } from "@/actions/profile";
import type { User as UserType } from "@/lib/repositories/types";
import { RoleBadge } from "@/components/ui/RoleBadge";
import styles from "@/styles/components/profile/Profile.module.css";
import { AvatarCropModal } from "./AvatarCropModal";
import { PasswordVisibilityToggle } from "@/components/ui/PasswordEye";

/**
 * ProfileForm — Komponen utama form profil
 * Tidak menerima props karena data user diambil dari session.
 */
export function ProfileForm() {
  // ----------------------------------------------------------
  // State untuk data user & form
  // ----------------------------------------------------------
  const [user, setUser] = useState<UserType | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // State untuk form profil
  const [formData, setFormData] = useState({
    fullName: "",
    identityNumber: "",
    schoolName: "",
    kelas: "",
  });

  // State untuk form ganti password
  const [passwordData, setPasswordData] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [showPasswords, setShowPasswords] = useState({
    currentPassword: false,
    newPassword: false,
    confirmPassword: false,
  });

  // State untuk avatar upload
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);

  // ----------------------------------------------------------
  // Fetch data user saat komponen dimount
  // ----------------------------------------------------------
  const fetchUser = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const profile = await getProfile();
      if (profile) {
        setUser(profile);
        setFormData({
          fullName: profile.fullName || "",
          identityNumber: profile.identityNumber || "",
          schoolName: (profile as any).schoolName || "",
          kelas: profile.kelas || "",
        });
      } else {
        setError("Gagal memuat data profil. Silakan refresh halaman.");
      }
    } catch (err) {
      console.error("Error fetching profile:", err);
      setError("Terjadi kesalahan saat memuat data profil.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchUser(); }, [fetchUser]);

  // ----------------------------------------------------------
  // Handler input change (generic untuk semua field text)
  // ----------------------------------------------------------
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  // ----------------------------------------------------------
  // Handler simpan profil
  // ----------------------------------------------------------
  const handleSaveProfile = async () => {
    if (!formData.fullName.trim()) {
      setError("Nama Lengkap wajib diisi.");
      return;
    }
    try {
      setSaving(true);
      setError(null);
      setSuccess(null);
      const result = await updateProfile({
        fullName: formData.fullName,
        identityNumber: formData.identityNumber,
        schoolName: formData.schoolName,
        kelas: formData.kelas,
      });
      if (result.success) {
        setSuccess("Profil berhasil diperbarui!");
        const updatedProfile = await getProfile();
        if (updatedProfile) setUser(updatedProfile);
      } else {
        setError(result.error || "Gagal menyimpan profil.");
      }
    } catch (err) {
      console.error("Error saving profile:", err);
      setError("Terjadi kesalahan saat menyimpan profil.");
    } finally {
      setSaving(false);
    }
  };

  // ----------------------------------------------------------
  // Handler ganti password
  // ----------------------------------------------------------
  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setPasswordData((prev) => ({ ...prev, [name]: value }));
  };

  const handleChangePassword = async () => {
    if (passwordData.newPassword.length < 8) {
      setError("Password baru minimal 8 karakter.");
      return;
    }
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setError("Konfirmasi password tidak sesuai.");
      return;
    }
    if (!passwordData.currentPassword) {
      setError("Password saat ini wajib diisi.");
      return;
    }
    try {
      setChangingPassword(true);
      setError(null);
      setSuccess(null);
      const result = await changePassword(
        passwordData.currentPassword,
        passwordData.newPassword
      );
      if (result.success) {
        setSuccess("Password berhasil diubah!");
        setPasswordData({ currentPassword: "", newPassword: "", confirmPassword: "" });
      } else {
        setError(result.error || "Gagal mengubah password.");
      }
    } catch (err) {
      console.error("Error changing password:", err);
      setError("Terjadi kesalahan saat mengubah password.");
    } finally {
      setChangingPassword(false);
    }
  };

  // ----------------------------------------------------------
  // Handler avatar upload — Upload langsung dari client
  // Alur: pilih file → kompres → upload ke Supabase Storage →
  //        update avatar_url di database via server action
  // ----------------------------------------------------------
  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
      setError("Tipe file tidak didukung. Gunakan JPG, PNG, WebP, atau GIF."); return;
    }
    if (file.size > 10 * 1024 * 1024) { setError("Ukuran file terlalu besar. Maksimal 10MB."); return; }
    setError(null); setSuccess(null); setCropFile(file);
  };

  const handleCroppedAvatar = async (cropped: File) => {
    try {
      setUploadingAvatar(true);
      const fd = new FormData(); fd.append("file", cropped); fd.append("bucket", "avatars");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) { setError("Gagal upload foto: " + (data.error || "Unknown error")); return; }
      const result = await updateProfile({ avatarUrl: data.url });
      if (result.success) {
        setSuccess("Foto profil berhasil diperbarui!");
        setUser((prev) => prev ? { ...prev, avatarUrl: data.url } : prev);
        setAvatarPreview(data.url); setCropFile(null);
      } else setError(result.error || "Gagal menyimpan foto profil.");
    } catch { setError("Terjadi kesalahan saat upload foto profil."); }
    finally { setUploadingAvatar(false); }
  };

  // ----------------------------------------------------------
  // Helper: dapatkan class badge berdasarkan role
  // ----------------------------------------------------------
  const getBadgeClass = (role: string) => {
    switch (role) {
      case "siswa": return styles.badgeSiswa;
      case "pembimbing": return styles.badgePembimbing;
      case "admin": return styles.badgeAdmin;
      default: return "";
    }
  };

  // ----------------------------------------------------------
  // Helper: URL avatar yang aktif (preview atau dari user)
  // ----------------------------------------------------------
  const currentAvatar = avatarPreview || user?.avatarUrl || null;

  // ----------------------------------------------------------
  // Render: Loading state
  // ----------------------------------------------------------
  if (loading) {
    return (
      <div className={styles.loadingContainer}>
        <Loader2 className="h-8 w-8 animate-spin text-[#2563eb]" />
        <p>Memuat data profil...</p>
      </div>
    );
  }

  // ----------------------------------------------------------
  // Render: Form profil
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

      {/* ==========================================
          SECTION 0: Foto Profil
          - Upload gambar yang dikompres agresif (max 150KB)
          - Preview langsung tanpa refresh halaman
          ========================================== */}
      <Card variant="skylearn" data-tour="profile-photo">
        <div className={styles.formSectionTitle}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Camera className="h-5 w-5 text-[#2563eb]" />
            <span>Foto Profil</span>
          </div>
        </div>
        <p className={styles.formSectionDesc}>
          Upload foto profil kamu. Foto akan dikompres otomatis agar ukuran kecil.
        </p>

        <div style={{ display: "flex", alignItems: "center", gap: "1.5rem" }}>
          {/* Avatar Preview — tampilkan foto atau huruf pertama */}
          <div
            style={{
              width: "80px",
              height: "80px",
              borderRadius: "9999px",
              background: currentAvatar ? "transparent" : "#dbeafe",
              color: "#1d4ed8",
              fontSize: "2rem",
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              border: "3px solid #E2E8F0",
              overflow: "hidden",
            }}
          >
            {currentAvatar ? (
              <img
                src={currentAvatar}
                alt={user?.fullName || "Avatar"}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : (
              user?.fullName?.charAt(0).toUpperCase() || "U"
            )}
          </div>

          {/* Upload Button + info kompresi */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleAvatarUpload}
              className="hidden"
              id="avatar-upload"
            />
            <label htmlFor="avatar-upload">
              <Button
                variant="outline"
                size="md"
                isLoading={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                type="button"
              >
                <Camera className="h-4 w-4" />
                {uploadingAvatar ? "Mengkompres & Upload..." : currentAvatar ? "Ganti Foto" : "Upload Foto"}
              </Button>
            </label>
            <p style={{ fontSize: "0.75rem", color: "#94A3B8", marginTop: "0.5rem" }}>
              JPG, PNG, WebP, atau GIF. Akan dikompres ke max 150KB.
            </p>
          </div>
        </div>
      </Card>

      {/* ==========================================
          SECTION 1: Data Profil
          - Form edit nama, NIS/NIP, kelas
          - Email dan role hanya ditampilkan (readonly)
          ========================================== */}
      <Card variant="skylearn" data-tour="profile-data">
        <div className={styles.formSectionTitle}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <User className="h-5 w-5 text-[#2563eb]" />
            <span>Data Profil</span>
          </div>
        </div>
        <p className={styles.formSectionDesc}>
          Informasi diri kamu. Email dan Role tidak bisa diubah.
        </p>

        {/* Nama Lengkap — wajib diisi */}
        <div className={styles.formField}>
          <label className={styles.formLabel} htmlFor="fullName">
            Nama Lengkap <span style={{ color: "#EF4444" }}>*</span>
          </label>
          <input
            id="fullName"
            name="fullName"
            type="text"
            className={styles.formInput}
            value={formData.fullName}
            onChange={handleInputChange}
            placeholder="Masukkan nama lengkap"
          />
        </div>

        {/* Email — readonly, dari auth system */}
        <div className={styles.formField}>
          <label className={styles.formLabel} htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            className={styles.formInputDisabled}
            value={user?.email || ""}
            disabled
          />
        </div>

        {/* Role — ditampilkan sebagai badge warna */}
        <div className={styles.formField}>
          <label className={styles.formLabel}>Role</label>
          <div>
            {user?.role && (
              <RoleBadge role={user.role} size="md" />
            )}
          </div>
        </div>

        {/* NIS/NIM — untuk siswa, NIP/NIK untuk pembimbing/admin */}
        <div className={styles.formField}>
          <label className={styles.formLabel} htmlFor="identityNumber">
            {user?.role === "siswa" ? "NIS" : "NIP / NIK"}
          </label>
          <input
            id="identityNumber"
            name="identityNumber"
            type="text"
            className={styles.formInput}
            value={formData.identityNumber}
            onChange={handleInputChange}
            placeholder={user?.role === "siswa" ? "Masukkan NIS" : "Masukkan NIP / NIK"}
          />
        </div>


        {user?.role === "siswa" && (
          <div className={styles.formField}>
            <label className={styles.formLabel} htmlFor="schoolName">Nama Sekolah Asal</label>
            <input id="schoolName" name="schoolName" type="text" className={styles.formInput} value={formData.schoolName} onChange={handleInputChange} placeholder="Contoh: SMK Persada Husada Indonesia" />
          </div>
        )}
        {/* Kelas — hanya untuk siswa */}
        {user?.role === "siswa" && (
          <div className={styles.formField}>
            <label className={styles.formLabel} htmlFor="kelas">Kelas</label>
            <input
              id="kelas"
              name="kelas"
              type="text"
              className={styles.formInput}
              value={formData.kelas}
              onChange={handleInputChange}
              placeholder="Contoh: XII RPL 1"
            />
          </div>
        )}

        {/* Tombol simpan profil */}
        <div className={styles.formActions}>
          <Button variant="primary" size="md" isLoading={saving} onClick={handleSaveProfile}>
            <Save className="h-4 w-4" />
            Simpan Perubahan
          </Button>
        </div>
      </Card>

      {/* ==========================================
          SECTION 2: Ubah Password
          - Verifikasi password lama sebelum ganti
          - Password baru minimal 8 karakter
          ========================================== */}
      <Card variant="skylearn" data-tour="profile-password">
        <div className={styles.formSectionTitle}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Key className="h-5 w-5 text-[#2563eb]" />
            <span>Ubah Password</span>
          </div>
        </div>
        <p className={styles.formSectionDesc}>
          Gunakan password yang kuat dan jangan bagikan ke siapa pun.
        </p>

        {/* Info box — tips keamanan */}
        <div className={styles.infoBox}>
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>Password minimal 8 karakter. Gunakan kombinasi huruf dan angka untuk keamanan lebih.</span>
        </div>

        {/* Password Saat Ini — untuk verifikasi */}
        <div className={styles.formField}>
          <label className={styles.formLabel} htmlFor="currentPassword">Password Saat Ini</label>
          <div style={{ position: "relative" }}>
            <input
              id="currentPassword"
              name="currentPassword"
              type={showPasswords.currentPassword ? "text" : "password"}
              className={styles.formInput} style={{ paddingRight: 52 }}
              value={passwordData.currentPassword}
              onChange={handlePasswordChange}
              placeholder="Masukkan password saat ini"
            />
            <PasswordVisibilityToggle show={showPasswords.currentPassword} label="password saat ini" onToggle={() => setShowPasswords((s) => ({ ...s, currentPassword: !s.currentPassword }))} />
          </div>
        </div>

        {/* Password Baru */}
        <div className={styles.formField}>
          <label className={styles.formLabel} htmlFor="newPassword">Password Baru</label>
          <div style={{ position: "relative" }}>
            <input
              id="newPassword"
              name="newPassword"
              type={showPasswords.newPassword ? "text" : "password"}
              className={styles.formInput} style={{ paddingRight: 52 }}
              value={passwordData.newPassword}
              onChange={handlePasswordChange}
              placeholder="Minimal 8 karakter"
              minLength={6}
            />
            <PasswordVisibilityToggle show={showPasswords.newPassword} label="password baru" onToggle={() => setShowPasswords((s) => ({ ...s, newPassword: !s.newPassword }))} />
          </div>
        </div>

        {/* Konfirmasi Password Baru — harus sama */}
        <div className={styles.formField}>
          <label className={styles.formLabel} htmlFor="confirmPassword">Konfirmasi Password Baru</label>
          <div style={{ position: "relative" }}>
            <input
              id="confirmPassword"
              name="confirmPassword"
              type={showPasswords.confirmPassword ? "text" : "password"}
              className={styles.formInput} style={{ paddingRight: 52 }}
              value={passwordData.confirmPassword}
              onChange={handlePasswordChange}
              placeholder="Ketik ulang password baru"
            />
            <PasswordVisibilityToggle show={showPasswords.confirmPassword} label="konfirmasi password baru" onToggle={() => setShowPasswords((s) => ({ ...s, confirmPassword: !s.confirmPassword }))} />
          </div>
        </div>

        {/* Tombol ganti password */}
        <div className={styles.formActions}>
          <Button variant="primary" size="md" isLoading={changingPassword} onClick={handleChangePassword}>
            <Key className="h-4 w-4" />
            Ganti Password
          </Button>
        </div>
      </Card>
      {cropFile && <AvatarCropModal file={cropFile} onCancel={() => setCropFile(null)} onSave={handleCroppedAvatar} />}
    </div>
  );
}
