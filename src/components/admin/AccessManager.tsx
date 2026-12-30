"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, X } from "@coolicons/react";
import { PERMISSIONS, effectivePermissions, type PermissionKey } from "@/lib/auth/permissions";
import type { Role } from "@/lib/auth/guard-rules";
import { setCustomPermissions } from "@/actions/permissions";
import { RoleBadge } from "@/components/ui/RoleBadge";
import styles from "@/styles/components/admin/AccessManager.module.css";

/*
 * UI kelola hak akses.
 * Owner/root bisa mengatur semua hak, termasuk memberikan
 * "Atur hak akses pengguna". Akun yang diberi hak itu bisa mengatur
 * pengguna lain, tetapi hanya hak yang ia sendiri miliki dan tidak
 * bisa meneruskan hak pengatur akses ke orang lain.
 */
export function AccessManager({
  userId,
  userName,
  role,
  custom,
  callerRole,
  callerPermissions,
}: {
  userId: string;
  userName: string;
  role: string;
  custom: Record<string, boolean> | null;
  callerRole: string;
  callerPermissions: PermissionKey[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [checked, setChecked] = useState<Set<PermissionKey>>(
    () => new Set(effectivePermissions(role as Role, custom)),
  );
  const ownerTier = callerRole === "owner" || callerRole === "root";

  function canToggle(key: PermissionKey) {
    if (ownerTier) return true;
    if (key === "access.manage") return false;
    return callerPermissions.includes(key);
  }

  async function save(reset = false) {
    setBusy(true);
    setMsg("");
    const payload = reset
      ? null
      : Object.fromEntries(PERMISSIONS.map((p) => [p.key, checked.has(p.key)]));
    const res = await setCustomPermissions(userId, payload);
    setBusy(false);
    setMsg(res.message);
    if (res.success) {
      router.refresh();
      if (!reset) setOpen(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={styles.trigger}>
        <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Hak Akses (
        {effectivePermissions(role as Role, custom).length})
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Hak akses ${userName}`}
          className={styles.backdrop}
          onClick={() => setOpen(false)}
        >
          <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
            <div className={styles.head}>
              <div>
                <h3 className={styles.title}>Hak Akses — {userName}</h3>
                <RoleBadge role={role} />
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setOpen(false)}
                className={styles.close}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className={styles.body}>
              <p className={styles.hint}>
                Centang berarti boleh, kosong berarti dicabut.{" "}
                <strong>{checked.size} dari {PERMISSIONS.length} hak</strong> sedang aktif.
                {ownerTier
                  ? " Hak “Atur hak akses pengguna” membuat akun ini bisa mengatur hak orang lain."
                  : " Kamu hanya bisa mengubah hak yang kamu sendiri miliki; hak pengatur akses hanya bisa diberikan owner."}
              </p>
              <div className={styles.list}>
                {PERMISSIONS.map((p) => {
                  const disabled = !canToggle(p.key);
                  return (
                    <label
                      key={p.key}
                      className={`${styles.row} ${checked.has(p.key) ? styles.rowOn : ""} ${disabled ? styles.rowDisabled : ""}`}
                    >
                      <input
                        type="checkbox"
                        className={styles.check}
                        checked={checked.has(p.key)}
                        disabled={disabled}
                        onChange={(e) =>
                          setChecked((prev) => {
                            const n = new Set(prev);
                            if (e.target.checked) n.add(p.key);
                            else n.delete(p.key);
                            return n;
                          })
                        }
                      />
                      <span className={styles.rowText}>
                        <span className={styles.rowLabel}>{p.label}</span>
                        <span className={styles.rowDesc}>
                          {p.description}
                          {disabled && p.key === "access.manage"
                            ? " Hanya owner yang bisa mengubahnya."
                            : disabled
                              ? " Kamu tidak memiliki hak ini."
                              : ""}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {msg && (
                <p role="alert" className={styles.error}>
                  {msg}
                </p>
              )}
            </div>
            <div className={styles.foot}>
              <button
                type="button"
                disabled={busy}
                onClick={() => save(false)}
                className={styles.save}
              >
                {busy ? "Menyimpan…" : "Simpan Hak Akses"}
              </button>
              {ownerTier && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => save(true)}
                  className={styles.reset}
                >
                  Reset ke Role
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
