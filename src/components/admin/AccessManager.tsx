"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, X } from "@coolicons/react";
import { PERMISSIONS, effectivePermissions, type PermissionKey } from "@/lib/auth/permissions";
import type { Role } from "@/lib/auth/guard-rules";
import { setCustomPermissions } from "@/actions/permissions";
import { RoleBadge } from "@/components/ui/RoleBadge";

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
      <button type="button" onClick={() => setOpen(true)} style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 44, padding: "6px 12px", borderRadius: 10, border: "1px solid var(--border,#e2e8f0)", background: "var(--surface,#fff)", fontWeight: 600, cursor: "pointer" }}>
        <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Hak Akses ({effectivePermissions(role as Role, custom).length})
      </button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label={`Hak akses ${userName}`} style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(15,23,42,.45)", display: "flex", alignItems: "flex-end", justifyContent: "center", padding: 12 }} onClick={() => setOpen(false)}>
          <div style={{ background: "var(--surface,#fff)", borderRadius: 16, padding: 20, width: "100%", maxWidth: 520, maxHeight: "88dvh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div><h3 style={{ margin: "0 0 6px", fontSize: 18 }}>Hak Akses — {userName}</h3><RoleBadge role={role} /></div>
              <button type="button" aria-label="Tutup" onClick={() => setOpen(false)} style={{ minWidth: 44, minHeight: 44, border: 0, background: "transparent", cursor: "pointer" }}><X className="h-5 w-5" /></button>
            </div>
            <p style={{ color: "var(--muted,#64748b)", fontSize: 14 }}>Centang = boleh, kosong = dicabut. Default mengikuti role; perubahan ini override per pengguna.</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {PERMISSIONS.map((p) => (
                <label key={p.key} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 44, padding: "6px 8px", borderRadius: 10, cursor: "pointer" }}>
                  <input type="checkbox" checked={checked.has(p.key)} onChange={(e) => setChecked((prev) => { const n = new Set(prev); e.target.checked ? n.add(p.key) : n.delete(p.key); return n; })} style={{ width: 20, height: 20 }} />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
            {msg && <p role="alert" style={{ color: "#B91C1C", fontSize: 14 }}>{msg}</p>}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
              <button type="button" disabled={busy} onClick={() => save(false)} style={{ flex: 1, minHeight: 44, borderRadius: 10, border: 0, background: "#177e78", color: "#fff", fontWeight: 700, cursor: "pointer" }}>{busy ? "Menyimpan…" : "Simpan Hak Akses"}</button>
              <button type="button" disabled={busy} onClick={() => save(true)} style={{ minHeight: 44, padding: "0 16px", borderRadius: 10, border: "1px solid var(--border,#e2e8f0)", background: "var(--surface,#fff)", fontWeight: 600, cursor: "pointer" }}>Reset ke Role</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
