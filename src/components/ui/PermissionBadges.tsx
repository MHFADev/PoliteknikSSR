"use client";
import { ShieldCheck, CircleSlash } from "@coolicons/react";
import { PERMISSIONS, effectivePermissions } from "@/lib/auth/permissions";
import type { Role } from "@/lib/auth/guard-rules";

/** Badge hak akses efektif per pengguna: jumlah + sumber (custom/role) + daftar ringkas. */
export function PermissionBadges({ role, custom }: { role: string; custom?: Record<string, boolean> | null }) {
  const eff = effectivePermissions(role as Role, custom ?? null);
  const isCustom = !!custom && Object.keys(custom).length > 0;
  const labels = PERMISSIONS.filter((p) => eff.includes(p.key)).map((p) => p.label);
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 4, maxWidth: "100%" }}>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, background: eff.length ? "#E6F7F6" : "#F3F4F6", color: eff.length ? "#0F766E" : "#4B5563", border: "1px solid #0F766E33", borderRadius: 999, padding: "2px 10px", fontSize: 12, fontWeight: 700, whiteSpace: "nowrap" }}>
          {eff.length ? <ShieldCheck className="h-4 w-4" aria-hidden="true" /> : <CircleSlash className="h-4 w-4" aria-hidden="true" />}
          {eff.length} hak akses
        </span>
        <span style={{ fontSize: 12, fontWeight: 600, color: isCustom ? "#6D28D9" : "#475569" }}>
          {isCustom ? "Custom (diatur owner)" : "Ikut role"}
        </span>
      </span>
      {labels.length > 0 && (
        <span style={{ fontSize: 12, lineHeight: 1.45, color: "#475569", overflowWrap: "anywhere" }}>
          {labels.join(" · ")}
        </span>
      )}
    </span>
  );
}
