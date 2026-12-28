"use client";
import { useState } from "react";
import { ShieldCheck, CircleSlash } from "@coolicons/react";
import { PERMISSIONS, effectivePermissions } from "@/lib/auth/permissions";
import type { Role } from "@/lib/auth/guard-rules";
import styles from "@/styles/components/ui/PermissionBadges.module.css";

/** Badge hak akses efektif: jumlah + sumber + daftar ringkas maks 2 baris, bisa dibuka.
 *  Di HP (<=820px, CSS) pill+sumber sebaris dengan badge role/status di kartu
 *  pengguna, daftar hak sembunyi sampai tombol "Lihat hak" ditekan. */
export function PermissionBadges({ role, custom }: { role: string; custom?: Record<string, boolean> | null }) {
  const [open, setOpen] = useState(false);
  const eff = effectivePermissions(role as Role, custom ?? null);
  const isCustom = !!custom && Object.keys(custom).length > 0;
  const labels = PERMISSIONS.filter((p) => eff.includes(p.key)).map((p) => p.label);
  const full = labels.join(" · ");
  return (
    <span className={styles.wrap}>
      <span className={styles.top}>
        <span className={`${styles.pill} ${eff.length ? "" : styles.pillEmpty}`}>
          {eff.length ? <ShieldCheck className="h-4 w-4" aria-hidden="true" /> : <CircleSlash className="h-4 w-4" aria-hidden="true" />}
          <span className={styles.labelFull}>{eff.length} hak akses</span>
          <span className={styles.labelShort}>{eff.length} hak</span>
        </span>
        <span className={`${styles.source} ${isCustom ? styles.sourceCustom : ""}`}>
          <span className={styles.labelFull}>{isCustom ? "Custom (diatur owner)" : "Ikut role"}</span>
          <span className={styles.labelShort}>{isCustom ? "Custom" : "Ikut role"}</span>
        </span>
      </span>
      {labels.length > 0 && (
        <>
          <span className={`${styles.list} ${open ? styles.listOpen : ""}`} title={full}>{full}</span>
          <button
            type="button"
            className={`${styles.more} ${labels.length <= 3 ? styles.moreFew : ""}`}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <span className={styles.labelFull}>{open ? "Tutup daftar" : `Lihat semua ${labels.length} hak`}</span>
            <span className={styles.labelShort}>{open ? "Tutup hak" : "Lihat hak"}</span>
          </button>
        </>
      )}
    </span>
  );
}
