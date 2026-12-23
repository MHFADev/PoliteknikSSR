"use client"

import { useRef, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  X,
  Bug,
  TriangleWarning as AlertTriangle,
  Bulb as Lightbulb,
  PaperPlane as Send,
  Spinner as Loader2,
  CircleCheck as CheckCircle,
  CircleWarning as AlertCircle,
  Image as ImageIcon,
  Trash as Trash2,
} from "@coolicons/react";
import { sendReport } from "@/actions/report"

const REPORT_TYPES = [
  { value: "Bug", label: "Bug / Error", icon: Bug, color: "#EF4444" },
  { value: "Saran", label: "Saran", icon: Lightbulb, color: "#F59E0B" },
  { value: "Masalah Akun", label: "Masalah Akun", icon: AlertTriangle, color: "#F97316" },
  { value: "Lainnya", label: "Lainnya", icon: AlertCircle, color: "#64748B" },
]

type Props = { open: boolean; onClose: () => void }

export function ReportDialog({ open, onClose }: Props) {
  const [type, setType] = useState("Bug")
  const [message, setMessage] = useState("")
  const [sending, setSending] = useState(false)
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null)
  const [image, setImage] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [compressing, setCompressing] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const clearImage = () => {
    if (preview) URL.revokeObjectURL(preview)
    setImage(null); setPreview(null)
    if (fileRef.current) fileRef.current.value = ""
  }

  const pickImage = async (file: File | undefined) => {
    if (!file) return
    if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) {
      setStatus({ ok: false, msg: "Screenshot harus berupa gambar PNG, JPG, WebP, atau GIF." }); return
    }
    setStatus(null); setCompressing(true)
    try {
      let out: File = file
      if (file.type !== "image/gif" && file.size > 1024 * 1024) {
        const { default: imageCompression } = await import("browser-image-compression")
        out = await imageCompression(file, { maxSizeMB: 1, maxWidthOrHeight: 1920, useWebWorker: true })
      }
      if (out.size > 5 * 1024 * 1024) {
        setStatus({ ok: false, msg: "Screenshot maksimal 5 MB. Perkecil dulu ya." }); return
      }
      clearImage()
      setImage(out); setPreview(URL.createObjectURL(out))
    } catch {
      setStatus({ ok: false, msg: "Gagal memproses gambar. Coba gambar lain." })
    } finally { setCompressing(false) }
  }

  const handleSend = async () => {
    if (!message.trim() || sending) return
    setSending(true)
    setStatus(null)
    const form = new FormData()
    if (image) form.append("screenshot", image)
    const res = await sendReport(type, message.trim(), form)
    setStatus({ ok: !res.error, msg: res.error || "Laporan berhasil dikirim! Terima kasih." })
    setSending(false)
    if (!res.error) {
      setMessage(""); clearImage()
      setTimeout(() => { setStatus(null); onClose() }, 2000)
    }
  }

  const s = (obj: Record<string, string>) => obj as React.CSSProperties

  return (
    <AnimatePresence>
      {open && (
        <motion.div style={s({ position: "fixed", inset: "0", zIndex: "9999", display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" })} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div style={s({ position: "absolute", inset: "0", background: "rgba(15,23,42,0.5)", backdropFilter: "blur(4px)" })} onClick={onClose} />
          <motion.div role="dialog" aria-modal="true" aria-label="Lapor"
            style={s({ position: "relative", width: "100%", maxWidth: "480px", borderRadius: "20px", border: "1px solid var(--color-outline)", background: "var(--bg-card)", boxShadow: "0 16px 48px rgba(0,0,0,0.12)", padding: "24px", maxHeight: "90vh", overflowY: "auto" })}
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ type: "spring", damping: 26, stiffness: 300 }}
          >
            <div style={s({ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "20px" })}>
              <h3 style={s({ fontSize: "18px", fontWeight: "700", color: "var(--color-deep)", display: "flex", alignItems: "center", gap: "8px", margin: "0" })}>
                <Bug className="h-5 w-5 text-indigo-500" />
                Lapor
              </h3>
              <button onClick={onClose} style={s({ borderRadius: "9999px", padding: "6px", color: "var(--color-ink-subtle)", background: "none", border: "none", cursor: "pointer" })}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <p style={s({ fontSize: "0.8125rem", color: "var(--color-mist-dim)", margin: "0 0 16px", lineHeight: "1.6" })}>
              Temukan bug? Punya saran? Lapor langsung ke developer. Laporan akan dikirim ke Discord dan ditindaklanjuti secepatnya.
            </p>

            <div style={s({ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "16px" })}>
              {REPORT_TYPES.map((t) => {
                const active = type === t.value
                const Icon = t.icon
                return (
                  <button key={t.value} type="button" onClick={() => setType(t.value)}
                    style={s({ display: "flex", alignItems: "center", gap: "5px", padding: "6px 12px", borderRadius: "8px", border: active ? `2px solid ${t.color}` : "1px solid var(--color-outline)", background: active ? `${t.color}10` : "var(--bg-card)", cursor: "pointer", fontSize: "0.75rem", fontWeight: "600", color: active ? t.color : "var(--color-ink-muted)", transition: "all 0.15s" })}
                  >
                    <Icon className="h-4 w-4" />
                    {t.label}
                  </button>
                )
              })}
            </div>

            <label style={s({ fontSize: "0.8125rem", fontWeight: "600", color: "var(--color-deep)", marginBottom: "6px", display: "block" })}>
              Deskripsi Laporan
            </label>
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={5}
              placeholder="Jelaskan secara detail apa yang terjadi..."
              style={s({ width: "100%", padding: "10px 12px", borderRadius: "10px", border: "1px solid var(--color-outline)", fontSize: "0.8125rem", lineHeight: "1.6", resize: "vertical", outline: "none", boxSizing: "border-box", fontFamily: "inherit", background: "var(--bg-input)", color: "var(--color-ink)" })}
            />

            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden
              onChange={(e) => pickImage(e.target.files?.[0])} />
            {preview ? (
              <div style={s({ display: "flex", alignItems: "center", gap: "10px", marginTop: "12px", padding: "8px", borderRadius: "10px", border: "1px solid var(--color-outline)", background: "var(--bg-input)" })}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={preview} alt="Pratinjau screenshot" style={s({ width: "56px", height: "56px", objectFit: "cover", borderRadius: "8px" })} />
                <div style={s({ flex: "1", minWidth: "0", fontSize: "0.75rem", color: "var(--color-ink-muted)" })}>
                  Screenshot terlampir ({image ? Math.max(1, Math.round(image.size / 1024)) : 0} KB)
                </div>
                <button type="button" onClick={() => fileRef.current?.click()} style={s({ padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--color-outline)", background: "var(--bg-card)", fontSize: "0.75rem", fontWeight: "600", cursor: "pointer", color: "var(--color-ink-muted)" })}>Ganti</button>
                <button type="button" aria-label="Hapus screenshot" onClick={clearImage} style={s({ padding: "8px", borderRadius: "8px", border: "1px solid var(--color-outline)", background: "var(--bg-card)", cursor: "pointer", color: "#DC2626", display: "flex" })}><Trash2 className="h-4 w-4" /></button>
              </div>
            ) : (
              <button type="button" disabled={compressing} onClick={() => fileRef.current?.click()}
                style={s({ display: "flex", alignItems: "center", gap: "6px", marginTop: "12px", padding: "10px 14px", minHeight: "44px", borderRadius: "10px", border: "1px dashed var(--color-outline)", background: "var(--bg-input)", fontSize: "0.8125rem", fontWeight: "600", color: "var(--color-ink-muted)", cursor: compressing ? "wait" : "pointer" })}>
                {compressing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
                {compressing ? "Memproses gambar..." : "Tambah screenshot masalah (opsional)"}
              </button>
            )}

            {status && (
              <div style={s({ display: "flex", alignItems: "center", gap: "8px", padding: "8px 12px", borderRadius: "8px", marginTop: "12px", background: status.ok ? "#F0FDF4" : "#FEF2F2", color: status.ok ? "#166534" : "#991B1B", fontSize: "0.8125rem", fontWeight: "500" })}>
                {status.ok ? <CheckCircle className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
                {status.msg}
              </div>
            )}

            <div style={s({ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "16px" })}>
              <button onClick={onClose} style={s({ padding: "8px 16px", borderRadius: "10px", border: "1px solid var(--color-outline)", background: "var(--bg-card)", fontSize: "0.8125rem", fontWeight: "600", color: "var(--color-ink-muted)", cursor: "pointer" })}>
                Batal
              </button>
              <button onClick={handleSend} disabled={sending || compressing || !message.trim()}
                style={s({ display: "flex", alignItems: "center", gap: "6px", padding: "8px 18px", borderRadius: "10px", border: "none", background: !message.trim() ? "var(--color-ink-subtle)" : "linear-gradient(135deg, #6366F1, #4F46E5)", color: "#fff", fontSize: "0.8125rem", fontWeight: "600", cursor: sending || !message.trim() ? "not-allowed" : "pointer", transition: "all 0.15s" })}
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {sending ? "Mengirim..." : "Kirim Laporan"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}