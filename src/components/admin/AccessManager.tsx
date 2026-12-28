"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, X } from "@coolicons/react";
import { PERMISSIONS, effectivePermissions, type PermissionKey } from "@/lib/auth/permissions";
import type { Role } from "@/lib/auth/guard-rules";
import { setCustomPermissions } from "@/actions/permissions";
import { RoleBadge } from "@/components/ui/RoleBadge";
import styles from "@/styles/components/admin/AccessManager.module.css";

/** UI kelola hak akses — hanya dirender untuk owner (server juga owner-only). */
export function AccessManager({ userId, userName, role, custom }: {
  userId: string; userName: string; role: string; custom: Record<string, boolean> | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [checked, setChecked] = useState<Set<PermissionKey>>(() => new Set(effectivePermissions(role as Role, custom)));

  async function save(reset = false) {
    setBusy(true); setMsg("");
    const payload = reset ? null : Object.fromEntries(PERMISSIONS.map((p) => [p.key, checked.has(p.key)]));
    const res = await setCustomPermissions(userId, payload);
    setBusy(false); setMsg(res.message);
    if (res.success) { router.refresh(); if (!reset) setOpen(false); }
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={styles.trigger}>
        <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Hak Akses ({effectivePermissions(role as Role, custom).length})
      </button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label={`Hak akses ${userName}`} className={styles.backdrop} onClick={() => setOpen(false)}>
          <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
            <div className={styles.head}>
              <div><h3 className={styles.title}>Hak Akses — {userName}</h3><RoleBadge role={role} /></div>
              <button type="button" aria-label="Tutup" onClick={() => setOpen(false)} className={styles.close}><X className="h-5 w-5" /></button>
            </div>
            <div className={styles.body}>
              <p className={styles.hint}>Centang = boleh, kosong = dicabut. Default mengikuti role; perubahan ini override per pengguna.</p>
              <div className={styles.list}>
                {PERMISSIONS.map((p) => (
                  <label key={p.key} className={`${styles.row} ${checked.has(p.key) ? styles.rowOn : ""}`}>
                    <input type="checkbox" className={styles.check} checked={checked.has(p.key)} onChange={(e) => setChecked((prev) => { const n = new Set(prev); e.target.checked ? n.add(p.key) : n.delete(p.key); return n; })} />
                    <span>{p.label}</span>
                  </label>
                ))}
              </div>
              {msg && <p role="alert" className={styles.error}>{msg}</p>}
            </div>
            <div className={styles.foot}>
              <button type="button" disabled={busy} onClick={() => save(false)} className={styles.save}>{busy ? "Menyimpan…" : "Simpan Hak Akses"}</button>
              <button type="button" disabled={busy} onClick={() => save(true)} className={styles.reset}>Reset ke Role</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
