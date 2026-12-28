"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { X, ZoomIn, ZoomOut, Reload as RefreshCw } from "@coolicons/react";
import styles from "@/styles/components/profile/AvatarCrop.module.css";

const VIEW = 320, OUT = 512;
export function AvatarCropModal({ file, onCancel, onSave }: { file: File; onCancel: () => void; onSave: (f: File) => Promise<void> }) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; s: number } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { imgRef.current = img; setReady(true); };
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const base = useCallback(() => {
    const img = imgRef.current; if (!img) return 1;
    return Math.max(VIEW / img.naturalWidth, VIEW / img.naturalHeight);
  }, []);
  const clamp = useCallback((o: { x: number; y: number }, s: number) => {
    const img = imgRef.current; if (!img) return o;
    const w = img.naturalWidth * base() * s, h = img.naturalHeight * base() * s;
    return { x: Math.min(0, Math.max(VIEW - w, o.x)), y: Math.min(0, Math.max(VIEW - h, o.y)) };
  }, [base]);
  const center = useCallback((s: number) => {
    const img = imgRef.current; if (!img) return { x: 0, y: 0 };
    return clamp({ x: (VIEW - img.naturalWidth * base() * s) / 2, y: (VIEW - img.naturalHeight * base() * s) / 2 }, s);
  }, [base, clamp]);

  useEffect(() => { if (ready) setOffset(center(1)); }, [ready, center]);

  const draw = useCallback((ctx: CanvasRenderingContext2D, size: number, s: number, o: { x: number; y: number }) => {
    const img = imgRef.current; if (!img) return;
    const k = size / VIEW, b = base() * s * k;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, o.x * k, o.y * k, img.naturalWidth * b, img.naturalHeight * b);
  }, [base]);

  useEffect(() => {
    const c = canvasRef.current; if (!c || !ready) return;
    const ctx = c.getContext("2d"); if (ctx) draw(ctx, VIEW, scale, offset);
  }, [ready, scale, offset, draw]);

  const zoom = (s: number, cx = VIEW / 2, cy = VIEW / 2) => {
    const ns = Math.min(4, Math.max(1, s));
    setOffset((o) => clamp({ x: cx - (cx - o.x) * (ns / scale), y: cy - (cy - o.y) * (ns / scale) }, ns));
    setScale(ns);
  };

  const save = async () => {
    const c = document.createElement("canvas"); c.width = OUT; c.height = OUT;
    const ctx = c.getContext("2d"); if (!ctx) return;
    draw(ctx, OUT, scale, offset);
    setSaving(true);
    c.toBlob(async (blob) => {
      if (blob) await onSave(new File([blob], "avatar.jpg", { type: "image/jpeg" }));
      setSaving(false);
    }, "image/jpeg", 0.9);
  };

  return (
    <div className={styles.backdrop} role="dialog" aria-modal="true" aria-label="Atur foto profil">
      <div className={styles.sheet}>
        <div className={styles.head}>
          <div><h2>Atur foto profil</h2><p>Geser untuk posisi, cubit atau slider untuk ukuran.</p></div>
          <button className={styles.iconBtn} onClick={onCancel} aria-label="Batal"><X size={22} /></button>
        </div>
        <div className={styles.stage}>
          <canvas ref={canvasRef} width={VIEW} height={VIEW} tabIndex={0}
            aria-label="Area crop foto. Tombol panah geser posisi, plus minus zoom."
            className={styles.canvas}
            onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }}
            onPointerMove={(e) => {
              const prev = pointers.current.get(e.pointerId); if (!prev) return;
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              const pts = [...pointers.current.values()];
              if (pts.length === 2) {
                const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
                if (!pinch.current) pinch.current = { d, s: scale };
                else zoom(pinch.current.s * d / pinch.current.d);
              } else {
                const r = (e.target as HTMLElement).getBoundingClientRect(), k = VIEW / r.width;
                setOffset((o) => clamp({ x: o.x + (e.clientX - prev.x) * k, y: o.y + (e.clientY - prev.y) * k }, scale));
              }
            }}
            onPointerUp={(e) => { pointers.current.delete(e.pointerId); pinch.current = null; }}
            onPointerCancel={(e) => { pointers.current.delete(e.pointerId); pinch.current = null; }}
            onWheel={(e) => zoom(scale * (e.deltaY < 0 ? 1.08 : 0.93))}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 16 : 4;
              if (e.key.startsWith("Arrow")) { e.preventDefault(); setOffset((o) => clamp({ x: o.x + (e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0), y: o.y + (e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0) }, scale)); }
              if (e.key === "+" || e.key === "=") zoom(scale * 1.1);
              if (e.key === "-") zoom(scale / 1.1);
              if (e.key === "Escape") onCancel();
            }} />
          <div className={styles.ring} aria-hidden="true" />
        </div>
        <div className={styles.controls}>
          <ZoomOut size={20} aria-hidden="true" />
          <input type="range" min={1} max={4} step={0.01} value={scale} aria-label="Zoom foto"
            onChange={(e) => zoom(Number(e.target.value))} />
          <ZoomIn size={20} aria-hidden="true" />
          <button className={styles.reset} onClick={() => { setScale(1); setOffset(center(1)); }}>
            <RefreshCw size={18} /> Reset
          </button>
        </div>
        <div className={styles.actions}>
          <button className={styles.cancel} onClick={onCancel} disabled={saving}>Batal</button>
          <button className={styles.save} onClick={save} disabled={!ready || saving}>{saving ? "Menyimpan..." : "Simpan foto"}</button>
        </div>
      </div>
    </div>
  );
}
