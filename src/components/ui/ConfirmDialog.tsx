"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  TriangleWarning as AlertTriangle,
  CircleInfo as Info,
  X,
} from "@coolicons/react";

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "info";
  loading?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = "Ya",
  cancelLabel = "Batal",
  variant = "danger",
  loading = false,
}: ConfirmDialogProps) {
  const iconMap = {
    danger: <AlertTriangle className="h-5 w-5" />,
    warning: <AlertTriangle className="h-5 w-5" />,
    info: <Info className="h-5 w-5" />,
  };

  const colorMap = {
    danger: { icon: "#B91C1C", iconBg: "#FEF2F2", confirm: "#DC2626", confirmHover: "#B91C1C" },
    warning: { icon: "#92400E", iconBg: "#FFFBEB", confirm: "#B45309", confirmHover: "#92400E" },
    info: { icon: "#1d4ed8", iconBg: "#dbeafe", confirm: "#2563eb", confirmHover: "#1d4ed8" },
  };

  const colors = colorMap[variant];

  useEffect(() => {
    if (!open || loading) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, loading, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div style={{
          position: "fixed",
          inset: 0,
          zIndex: 55,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "16px",
        }}>
          <motion.div
            style={{
              position: "absolute",
              inset: 0,
              background: "rgba(15, 23, 42, 0.5)",
                          }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-label={title}
            style={{
              position: "relative",
              width: "100%",
              maxWidth: "400px",
              maxHeight: "calc(100dvh - 32px)",
              overflowY: "auto",
              background: "var(--bg-card, #ffffff)",
              borderRadius: "16px",
              border: "1px solid var(--color-outline, #E2E8F0)",
              boxShadow: "0 20px 60px rgba(0, 0, 0, 0.15)",
              padding: "1.5rem",
              // Dialog sering dirender di dalam sel tabel (nowrap + rata
              // tengah); tanpa reset ini judul/pesan kepotong tepi kanan.
              textAlign: "left",
              whiteSpace: "normal",
              overflowWrap: "anywhere",
            }}
            initial={{ opacity: 0, y: 24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              style={{
                position: "absolute",
                top: "12px",
                right: "12px",
                borderRadius: "10px",
                width: "44px",
                height: "44px",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--color-ink-muted, #475569)",
                background: "none",
                border: "none",
                cursor: "pointer",
                display: "flex",
              }}
            >
              <X className="h-4 w-4" />
            </button>

            <div style={{ display: "flex", alignItems: "flex-start", gap: "0.75rem", marginBottom: "1rem" }}>
              <div style={{
                width: "40px",
                height: "40px",
                borderRadius: "12px",
                background: colors.iconBg,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                color: colors.icon,
              }}>
                {iconMap[variant]}
              </div>
              <div style={{ minWidth: 0 }}>
                <h3 style={{
                  fontSize: "1rem",
                  fontWeight: 600,
                  color: "var(--color-deep, #0F172A)",
                  margin: 0,
                  paddingRight: "1.5rem",
                }}>
                  {title}
                </h3>
                <p style={{
                  fontSize: "0.875rem",
                  color: "var(--color-mist-dim, #64748B)",
                  margin: "0.375rem 0 0",
                  lineHeight: 1.5,
                }}>
                  {message}
                </p>
              </div>
            </div>

            <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                style={{
                  minHeight: "44px",
                  padding: "0.625rem 1rem",
                  fontSize: "0.875rem",
                  fontWeight: 500,
                  color: "var(--color-mist-dim, #64748B)",
                  background: "var(--color-surface-elevated, #F1F5F9)",
                  border: "1px solid var(--color-outline, #E2E8F0)",
                  borderRadius: "0.5rem",
                  cursor: loading ? "not-allowed" : "pointer",
                  transition: "background 150ms",
                }}
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={loading}
                style={{
                  minHeight: "44px",
                  padding: "0.625rem 1rem",
                  fontSize: "0.875rem",
                  fontWeight: 600,
                  color: "#fff",
                  background: loading ? "#64748B" : colors.confirm,
                  border: "none",
                  borderRadius: "0.5rem",
                  cursor: loading ? "not-allowed" : "pointer",
                  transition: "background 150ms",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.375rem",
                }}
                onMouseEnter={(e) => { if (!loading) e.currentTarget.style.background = colors.confirmHover; }}
                onMouseLeave={(e) => { if (!loading) e.currentTarget.style.background = colors.confirm; }}
              >
                {loading && (
                  <span style={{
                    width: "14px",
                    height: "14px",
                    border: "2px solid rgba(255,255,255,0.3)",
                    borderTopColor: "#fff",
                    borderRadius: "50%",
                    animation: "spin 0.6s linear infinite",
                  }} />
                )}
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
