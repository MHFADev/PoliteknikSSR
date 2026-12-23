"use client";

/*
 * Toast — umpan balik aksi yang terbaca, bukan nempel di tombol.
 * Panggil toast("...") dari mana saja; <ToastViewport /> dipasang
 * sekali di halaman (mis. Kelola Pengguna).
 */

import { useEffect, useState } from "react";
import {
  CircleCheck as CheckCircle2,
  CircleWarning as AlertCircle,
  X,
} from "@coolicons/react";
import styles from "@/styles/components/ui/Toast.module.css";

export type ToastType = "success" | "error";
interface ToastItem {
  id: number;
  type: ToastType;
  text: string;
}

const EVENT = "pkl-toast";
let counter = 0;

export function toast(text: string, type: ToastType = "success") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(EVENT, { detail: { id: ++counter, type, text } }),
  );
}

export function ToastViewport() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    function onToast(e: Event) {
      const item = (e as CustomEvent<ToastItem>).detail;
      setItems((prev) => [...prev.slice(-2), item]);
      setTimeout(
        () => setItems((prev) => prev.filter((i) => i.id !== item.id)),
        item.type === "error" ? 6000 : 4000,
      );
    }
    window.addEventListener(EVENT, onToast);
    return () => window.removeEventListener(EVENT, onToast);
  }, []);

  if (items.length === 0) return null;
  return (
    <div className={styles.viewport} aria-live="polite">
      {items.map((item) => (
        <div
          key={item.id}
          role={item.type === "error" ? "alert" : "status"}
          className={`${styles.toast} ${item.type === "error" ? styles.error : styles.success}`}
        >
          {item.type === "error" ? (
            <AlertCircle className={styles.icon} aria-hidden="true" />
          ) : (
            <CheckCircle2 className={styles.icon} aria-hidden="true" />
          )}
          <span className={styles.text}>{item.text}</span>
          <button
            type="button"
            className={styles.close}
            aria-label="Tutup notifikasi"
            onClick={() =>
              setItems((prev) => prev.filter((i) => i.id !== item.id))
            }
          >
            <X className={styles.icon} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
