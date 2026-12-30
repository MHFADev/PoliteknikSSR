"use client";

import {
  MapPin,
  CircleCheck as CheckCircle2,
  TriangleWarning as AlertTriangle,
  ShieldOff,
  Spinner as Loader2,
  Reload as RefreshCw,
  Navigation as LocateFixed,
} from "@coolicons/react";
import { useEffect, useState } from "react";
import type { GpsState } from "./useGpsCheck";

const TONE: Record<string, { bg: string; border: string; color: string }> = {
  inside: { bg: "#ECFDF5", border: "#A7F3D0", color: "#065F46" },
  outside: { bg: "#FFFBEB", border: "#FDE68A", color: "#92400E" },
  accuracy: { bg: "#FFFBEB", border: "#FDE68A", color: "#92400E" },
  denied: { bg: "#FEF2F2", border: "#FECACA", color: "#991B1B" },
  error: { bg: "#FEF2F2", border: "#FECACA", color: "#991B1B" },
  timeout: { bg: "#FEF2F2", border: "#FECACA", color: "#991B1B" },
  unavailable: { bg: "#FEF2F2", border: "#FECACA", color: "#991B1B" },
  "no-location": { bg: "#FFFBEB", border: "#FDE68A", color: "#92400E" },
  stale: { bg: "#FFFBEB", border: "#FDE68A", color: "#92400E" },
  locating: { bg: "#dbeafe", border: "rgba(37,99,235,.35)", color: "#1d4ed8" },
  idle: { bg: "#dbeafe", border: "rgba(37,99,235,.35)", color: "#1d4ed8" },
};

export function GpsStatusCard({
  state,
  onRetry,
  embedded = false,
}: {
  state: GpsState;
  onRetry: () => void;
  /** Di dalam kartu gabungan: tanpa latar/bingkai sendiri. */
  embedded?: boolean;
}) {
  const tone = TONE[state.status] ?? TONE.idle;
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const ageSec =
    state.fixTimestamp !== undefined
      ? Math.max(0, Math.floor((nowMs - state.fixTimestamp) / 1000))
      : undefined;
  const Icon =
    state.status === "inside"
      ? CheckCircle2
      : state.status === "denied"
        ? ShieldOff
        : state.status === "locating" || state.status === "idle"
          ? Loader2
          : state.status === "outside" || state.status === "accuracy"
            ? MapPin
            : AlertTriangle;
  const title =
    state.status === "inside"
      ? "Di dalam area PKL"
      : state.status === "outside"
        ? "Di luar radius"
        : state.status === "accuracy"
          ? "Akurasi GPS belum pas"
          : state.status === "denied"
            ? "Izin lokasi ditolak"
            : state.status === "no-location"
              ? "Titik lokasi belum diatur admin"
              : state.status === "stale"
                ? "Mengambil posisi terbaru…"
                : state.status === "locating"
                  ? "Mencari lokasi…"
                  : "GPS presensi";
  const showHint =
    state.status === "denied" ||
    state.status === "no-location" ||
    state.status === "error" ||
    state.status === "timeout" ||
    state.status === "unavailable";

  return (
    <div
      role="status"
      aria-live="polite"
      style={
        embedded
          ? { color: tone.color, display: "flex", flexDirection: "column", gap: "0.35rem" }
          : {
              background: tone.bg,
              border: `1px solid ${tone.border}`,
              color: tone.color,
              borderRadius: 12,
              padding: "0.875rem 1rem",
              display: "flex",
              flexDirection: "column",
              gap: "0.35rem",
            }
      }
    >
      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontWeight: 800, fontSize: "1.05rem" }}>
        <Icon className={`h-6 w-6 ${state.status === "locating" ? "animate-spin" : ""}`} />
        <span>{title}</span>
      </div>
      {(state.distanceMeters !== undefined || state.accuracyMeters !== undefined) && (
        <div style={{ fontSize: "0.9rem", fontVariantNumeric: "tabular-nums" }}>
          {state.distanceMeters !== undefined && (
            <>
              Jarak <strong>{state.distanceMeters} m</strong>
              {state.radiusMeters !== undefined && <> / radius {state.radiusMeters} m</>}
            </>
          )}
          {state.distanceMeters !== undefined && state.accuracyMeters !== undefined && " · "}
          {state.accuracyMeters !== undefined && (
            <>akurasi ±{state.accuracyMeters} m</>
          )}
        </div>
      )}
      {showHint && (
        <p style={{ fontSize: "0.85rem", lineHeight: 1.45, margin: 0 }}>
          {state.message}
          {state.status === "no-location" &&
            " Scan QR dari admin/pembimbing tetap bisa."}
        </p>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
        <span style={{ fontSize: "0.75rem", opacity: 0.75, fontVariantNumeric: "tabular-nums" }}>
          {ageSec !== undefined ? `Posisi diperbarui ${ageSec} detik lalu` : " "}
        </span>
        <button
          type="button"
          onClick={onRetry}
          style={{
            minHeight: 44,
            display: "inline-flex",
            alignItems: "center",
            gap: "0.4rem",
            padding: "0.5rem 0.9rem",
            borderRadius: 10,
            border: `1px solid ${tone.border}`,
            background: "#fff",
            color: tone.color,
            fontWeight: 600,
            fontSize: "0.85rem",
            cursor: "pointer",
          }}
        >
          {state.status === "idle" ? (
            <LocateFixed className="h-4 w-4" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          {state.status === "idle" ? "Aktifkan GPS" : "Perbarui Lokasi"}
        </button>
      </div>
    </div>
  );
}
