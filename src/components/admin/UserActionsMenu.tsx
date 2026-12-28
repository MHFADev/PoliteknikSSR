"use client";

/*
 * UserActionsMenu — menu aksi per pengguna (halaman Kelola Pengguna).
 * Semua aksi langsung terlihat (tanpa Show more/less), terkonfirmasi
 * untuk yang mengubah keadaan, feedback lewat toast, tabel refresh
 * via router.refresh() saja. Guard keamanan ada di server action.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  MoreVertical,
  CircleSlash as Ban,
  CircleCheck as CheckCircle2,
  Key as KeyRound,
  LogOut,
  UserCloseCorner as UserX,
  Check,
  Eye,
  EyeOff,
} from "@coolicons/react";
import {
  updateUserRole, deleteUser, blockUser, unblockUser,
  resetUserPassword, forceLogoutUser,
} from "@/actions/admin";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { RoleIcon } from "@/components/ui/RoleBadge";
import { toast } from "@/components/ui/Toast";
import styles from "@/styles/components/admin/UserActionsMenu.module.css";

interface UserActionsMenuProps {
  userId: string;
  userName: string;
  currentRole: string;
  isApproved: boolean;
  /** ID + role pemanggil dari server (bukan fetch client). */
  currentUserId?: string;
  callerRole?: string;
}

const ROLE_LABEL: Record<string, string> = {
  siswa: "Siswa",
  pembimbing: "Pembimbing",
  admin: "Admin",
  owner: "Owner",
  root: "Root",
};
const ROLE_DOT: Record<string, string> = {
  siswa: "#2563eb",
  pembimbing: "#15803d",
  admin: "#dc2626",
  owner: "#ea580c",
};

type ActionResult = { success: boolean; message?: string };
interface PendingConfirm {
  title: string;
  message: string;
  confirmLabel: string;
  variant: "danger" | "warning" | "info";
  successText: string;
  run: () => Promise<ActionResult>;
}

const MIN_PASSWORD = 6; // samakan aturan app (register/profil)

export function UserActionsMenu({
  userId,
  userName,
  currentRole,
  isApproved,
  currentUserId,
  callerRole = "admin",
}: UserActionsMenuProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [flip, setFlip] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top?: number; bottom?: number; right: number }>({ right: 8 });
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [showReset, setShowReset] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const isSelf = !!currentUserId && currentUserId === userId;
  const callerOwnerTier = callerRole === "owner" || callerRole === "root";
  const roles = ["siswa", "pembimbing", "admin", ...(callerOwnerTier ? ["owner"] : [])];

  const closeMenu = useCallback((refocus = false) => {
    setOpen(false);
    if (refocus) btnRef.current?.focus();
  }, []);

  const placeMenu = useCallback(() => {
    const btn = btnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuW = 240;
    const right = Math.max(8, Math.min(window.innerWidth - rect.right, window.innerWidth - menuW - 8));
    // Ukur menu asli bila sudah ter-render; perkiraan awal 420px.
    const menuH = menuRef.current?.offsetHeight || 420;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    if (spaceBelow < menuH && spaceAbove > spaceBelow) {
      setFlip(true);
      setMenuPos({ bottom: window.innerHeight - rect.top + 6, right });
    } else {
      setFlip(false);
      setMenuPos({ top: rect.bottom + 6, right });
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    placeMenu();
    const raf = requestAnimationFrame(placeMenu);
    window.addEventListener("resize", placeMenu);
    window.addEventListener("scroll", placeMenu, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", placeMenu);
      window.removeEventListener("scroll", placeMenu, true);
    };
  }, [open, placeMenu]);

  // Fokus item pertama saat menu dibuka (keyboard langsung bisa jalan).
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      menuRef.current
        ?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
        ?.focus();
    }, 30);
    return () => clearTimeout(t);
  }, [open]);

  function onMenuKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      closeMenu(true);
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)',
      ) ?? [],
    );
    if (items.length === 0) return;
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    let next = 0;
    if (e.key === "ArrowDown") next = idx < 0 ? 0 : (idx + 1) % items.length;
    if (e.key === "ArrowUp") next = idx <= 0 ? items.length - 1 : idx - 1;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = items.length - 1;
    items[next].focus();
  }

  async function runAction(run: () => Promise<ActionResult>, successText: string) {
    if (busy) return false;
    setBusy(true);
    try {
      const result = await run();
      if (!result.success) {
        toast(result.message || "Aksi gagal. Coba lagi.", "error");
        return false;
      }
      toast(successText);
      router.refresh();
      return true;
    } catch {
      toast("Aksi gagal. Periksa koneksi lalu coba lagi.", "error");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function askConfirm(c: PendingConfirm) {
    closeMenu();
    setConfirm(c);
  }

  async function handleConfirm() {
    if (!confirm || busy) return;
    const ok = await runAction(confirm.run, confirm.successText);
    if (ok) setConfirm(null);
  }

  async function handleResetPassword() {
    if (newPassword.length < MIN_PASSWORD) {
      setResetError(`Password minimal ${MIN_PASSWORD} karakter.`);
      return;
    }
    setResetError(null);
    const ok = await runAction(
      () => resetUserPassword(userId, newPassword),
      `Password ${userName} berhasil direset.`,
    );
    if (ok) {
      setShowReset(false);
      setNewPassword("");
      setShowPassword(false);
    } else {
      setResetError("Reset gagal. Lihat notifikasi untuk alasannya, lalu coba lagi.");
    }
  }

  const roleLabel = ROLE_LABEL[currentRole] ?? currentRole;

  return (
    <div>
      <button
        ref={btnRef}
        type="button"
        className={styles.trigger}
        aria-label={`Aksi untuk ${userName}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        onClick={() => (open ? closeMenu() : setOpen(true))}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) closeMenu(true);
        }}
      >
        <MoreVertical className={styles.triggerIcon} aria-hidden="true" />
      </button>

      {open && (
        <>
          <div className={styles.backdrop} onClick={() => closeMenu()} aria-hidden="true" />
          <div
            ref={menuRef}
            role="menu"
            aria-label={`Aksi untuk ${userName}`}
            className={`${styles.menu} ${flip ? styles.menuFlip : ""}`}
            style={menuPos}
            onKeyDown={onMenuKeyDown}
          >
            <div className={styles.sheetHeader}>
              <span className={styles.sheetAvatar} aria-hidden="true">
                {userName?.charAt(0).toUpperCase() || "?"}
              </span>
              <span>
                <span className={styles.sheetName}>{userName}</span>
                <br />
                <span className={styles.sheetRole}>
                  <RoleIcon role={currentRole} /> {roleLabel} · {isApproved ? "Aktif" : "Tidak aktif"}
                </span>
              </span>
            </div>

            <div className={styles.sectionLabel}>Ubah Role</div>
            {roles.map((role) => {
              const isCurrent = role === currentRole;
              return (
                <button
                  key={role}
                  type="button"
                  role="menuitem"
                  disabled={busy || isCurrent || isSelf}
                  className={`${styles.item} ${isCurrent ? styles.itemCurrent : ""}`}
                  aria-current={isCurrent ? "true" : undefined}
                  onClick={() =>
                    askConfirm({
                      title: "Ubah Role Pengguna",
                      message: `Ubah role ${userName} dari ${roleLabel} menjadi ${ROLE_LABEL[role]}? Hak aksesnya langsung berubah.`,
                      confirmLabel: `Ya, jadikan ${ROLE_LABEL[role]}`,
                      variant: "info",
                      successText: `Role ${userName} sekarang ${ROLE_LABEL[role]}.`,
                      run: () => updateUserRole(userId, role as never),
                    })
                  }
                >
                  <span style={{ color: ROLE_DOT[role], display: "inline-flex" }}><RoleIcon role={role} className="h-5 w-5" /></span>
                  <span className={styles.itemLabel}>{ROLE_LABEL[role]}</span>
                  {isCurrent && (
                    <span className={styles.currentChip}>
                      <Check aria-hidden="true" /> Saat ini
                    </span>
                  )}
                </button>
              );
            })}

            <div className={styles.divider} />
            <div className={styles.sectionLabel}>Keamanan</div>
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              className={styles.item}
              onClick={() => {
                closeMenu();
                setResetError(null);
                setShowReset(true);
              }}
            >
              <KeyRound className={styles.itemIcon} aria-hidden="true" />
              <span className={styles.itemLabel}>Reset Password</span>
            </button>
            {callerOwnerTier && !isSelf && (
              <button
                type="button"
                role="menuitem"
                disabled={busy}
                className={styles.item}
                onClick={() =>
                  askConfirm({
                    title: "Paksa Logout",
                    message: `Keluarkan ${userName} dari semua sesi aktif? Dia harus login lagi untuk masuk.`,
                    confirmLabel: "Ya, paksa logout",
                    variant: "warning",
                    successText: `${userName} sudah dikeluarkan dari semua sesi.`,
                    run: () => forceLogoutUser(userId),
                  })
                }
              >
                <LogOut className={styles.itemIcon} aria-hidden="true" />
                <span className={styles.itemLabel}>Paksa Logout</span>
              </button>
            )}

            <div className={styles.divider} />
            <div className={styles.sectionLabel}>Status Akun</div>
            {isApproved ? (
              <button
                type="button"
                role="menuitem"
                disabled={busy || isSelf}
                className={styles.item}
                onClick={() =>
                  askConfirm({
                    title: "Blokir Akun",
                    message: `Blokir akun ${userName}? Dia langsung dikeluarkan dan tidak bisa login sampai blokir dibuka.`,
                    confirmLabel: "Ya, blokir",
                    variant: "warning",
                    successText: `Akun ${userName} diblokir.`,
                    run: () => blockUser(userId),
                  })
                }
              >
                <Ban className={styles.itemIcon} aria-hidden="true" />
                <span className={styles.itemLabel}>Blokir Akun</span>
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                disabled={busy}
                className={styles.item}
                onClick={() =>
                  askConfirm({
                    title: "Buka Blokir / Aktifkan",
                    message: `Aktifkan kembali akun ${userName}? Dia bisa login lagi seperti biasa.`,
                    confirmLabel: "Ya, aktifkan",
                    variant: "info",
                    successText: `Akun ${userName} aktif kembali.`,
                    run: () => unblockUser(userId),
                  })
                }
              >
                <CheckCircle2 className={styles.itemIcon} aria-hidden="true" />
                <span className={styles.itemLabel}>Buka Blokir</span>
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              disabled={busy || isSelf}
              className={`${styles.item} ${styles.itemDanger}`}
              onClick={() =>
                askConfirm({
                  title: "Hapus Akun",
                  message: `Yakin ingin menghapus akun ${userName} (${roleLabel})? Akun dan aksesnya hilang permanen dan tidak dapat dibatalkan.`,
                  confirmLabel: "Ya, hapus permanen",
                  variant: "danger",
                  successText: `Akun ${userName} sudah dihapus.`,
                  run: () => deleteUser(userId),
                })
              }
            >
              <UserX className={styles.itemIcon} aria-hidden="true" />
              <span className={styles.itemLabel}>Hapus Akun</span>
            </button>

            {isSelf && (
              <p className={styles.selfNote}>
                Ini akun kamu sendiri — role, blokir, dan hapus dikunci demi keamanan.
              </p>
            )}
          </div>
        </>
      )}

      <ConfirmDialog
        open={!!confirm}
        onClose={() => !busy && setConfirm(null)}
        onConfirm={handleConfirm}
        title={confirm?.title ?? ""}
        message={confirm?.message ?? ""}
        confirmLabel={confirm?.confirmLabel ?? "Ya"}
        variant={confirm?.variant ?? "info"}
        loading={busy}
      />

      {showReset && (
        <div
          className={styles.dialogBackdrop}
          onClick={() => !busy && setShowReset(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Reset password ${userName}`}
            className={styles.dialog}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !busy) setShowReset(false);
              if (e.key === "Enter" && !busy) handleResetPassword();
            }}
          >
            <h3 className={styles.dialogTitle}>
              <KeyRound aria-hidden="true" /> Reset Password
            </h3>
            <p className={styles.dialogDesc}>
              Buat password baru untuk <strong>{userName}</strong>. Sampaikan
              password barunya lewat jalur aman, lalu minta dia menggantinya
              setelah login.
            </p>
            <label className={styles.fieldLabel} htmlFor={`reset-pw-${userId}`}>
              Password baru
            </label>
            <div className={styles.passwordWrap}>
              <input
                id={`reset-pw-${userId}`}
                type={showPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (resetError) setResetError(null);
                }}
                autoComplete="new-password"
                placeholder={`Minimal ${MIN_PASSWORD} karakter`}
                aria-invalid={!!resetError}
                aria-describedby={resetError ? `reset-pw-err-${userId}` : undefined}
                className={styles.passwordInput}
                autoFocus
                disabled={busy}
              />
              <button
                type="button"
                className={styles.eyeBtn}
                aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </button>
            </div>
            {resetError ? (
              <p id={`reset-pw-err-${userId}`} role="alert" className={styles.fieldError}>
                {resetError}
              </p>
            ) : (
              <p className={styles.fieldHint}>
                Minimal {MIN_PASSWORD} karakter, sama seperti aturan password aplikasi.
              </p>
            )}
            <div className={styles.dialogActions}>
              <button
                type="button"
                className={styles.btnCancel}
                disabled={busy}
                onClick={() => setShowReset(false)}
              >
                Batal
              </button>
              <button
                type="button"
                className={styles.btnPrimary}
                disabled={busy}
                onClick={handleResetPassword}
              >
                {busy && <span className={styles.spinner} aria-hidden="true" />}
                {busy ? "Menyimpan..." : "Simpan Password"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
