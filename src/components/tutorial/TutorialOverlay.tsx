"use client"

/**
 * TutorialOverlay — tutorial quest ala game.
 *
 * Mekaniknya (permintaan Hilmi):
 * - Langkah AKSI (menu/tab): sistem menyuruh "Ketuk menu X", user yang
 *   mengetuk sendiri target yang disorot. Sistem otomatis membaca klik
 *   pada target + perubahan pathname + target berikutnya muncul, lalu
 *   maju sendiri. Tidak ada router.push, tidak ada auto-click.
 * - Selama tutorial, semua di luar lubang spotlight + kartu terkunci:
 *   klik backdrop tidak skip (cuma petunjuk goyang), scroll dikunci,
 *   Tab berputar di target + tombol kartu, Enter tidak bisa bypass
 *   langkah aksi. Escape membuka konfirmasi lewati yang sadar.
 * - Menu tersembunyi (Lainnya di HP / Menu lainnya di sidebar) jadi
 *   sub-langkah aksi sendiri, bukan di-expand otomatis.
 * - Jeda konsisten lewat konstanta TIMING di bawah: deteksi klik ->
 *   sukses singkat -> tunggu halaman/target siap -> spotlight masuk.
 * - Target tidak ketemu setelah timeout -> kartu fallback jujur
 *   (Coba lagi / Lewati langkah), tutorial tidak menggantung.
 */

import { useEffect, useState, useCallback, useRef, useMemo } from "react"
import { usePathname } from "next/navigation"
import { motion, AnimatePresence, useReducedMotion } from "framer-motion"
import {
  X,
  ChevronLeft,
  ChevronRight,
  SkipForward,
  Sparkles,
  CursorClick as MousePointerClick,
  CircleCheck as CheckCircle2,
  RotateLeft as RotateCcw,
  MapPinOff,
} from "@coolicons/react";
import { TUTORIAL_STEPS, TUTORIAL_GROUPS } from "@/lib/tutorial/steps"
import type { TutorialStep, PageGroup } from "@/lib/tutorial/steps"
import styles from "@/styles/components/tutorial/TutorialOverlay.module.css"

type Props = {
  role: string
  onComplete: () => void
  steps?: TutorialStep[]
  groups?: PageGroup[]
}

/** Semua jeda tutorial di satu tempat, biar ritmenya konsisten. */
const TIMING = {
  /** State "Bagus!" sesudah klik target benar, sebelum langkah berikut. */
  SUCCESS_MS: 550,
  /** State sukses sesudah mengetuk Lainnya/Menu lainnya (lebih singkat). */
  EXPAND_SUCCESS_MS: 400,
  /** Batas menunggu target/halaman siap sebelum kartu fallback muncul. */
  SEEK_TIMEOUT_MS: 6000,
  /** Interval polling saat mencari target + pathname. */
  SEEK_POLL_MS: 80,
  /** Masa tenggang sebelum menyimpulkan menu tersembunyi di Lainnya. */
  EXPAND_GRACE_MS: 350,
  /** Tunggu scroll sistem ke target selesai sebelum spotlight diukur. */
  SCROLL_SETTLE_MS: 380,
  /** Durasi animasi petunjuk goyang saat klik backdrop. */
  NUDGE_MS: 450,
} as const

type Phase = "seeking" | "ready" | "success" | "missing"
type Sub = "main" | "expand" | "menu"

function visibleEl(sel: string): HTMLElement | null {
  const els = document.querySelectorAll<HTMLElement>(sel)
  for (const el of els) {
    const r = el.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) continue
    const cs = window.getComputedStyle(el)
    if (cs.display === "none" || cs.visibility === "hidden") continue
    return el
  }
  return null
}

function expandSelector(): string {
  return window.matchMedia("(max-width: 1023px)").matches
    ? "[data-tour='expand-more']"
    : "[data-tour='expand-sidebar']"
}

function expandLabel(): string {
  return window.matchMedia("(max-width: 1023px)").matches
    ? "Ketuk Lainnya"
    : "Ketuk Menu lainnya"
}

function calcPlacement(rect: DOMRect, w: number, h: number, gap = 14) {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const clampTop = (t: number) => Math.min(Math.max(16, t), Math.max(16, vh - h - 16))
  const clampLeft = (l: number) => Math.min(Math.max(16, l), Math.max(16, vw - w - 16))

  if (rect.right + gap + w <= vw - 16) {
    return { left: clampLeft(rect.right + gap), top: clampTop(rect.top + rect.height / 2 - h / 2), arrow: "left" as const }
  }
  if (rect.left - gap - w >= 16) {
    return { left: clampLeft(rect.left - gap - w), top: clampTop(rect.top + rect.height / 2 - h / 2), arrow: "right" as const }
  }
  if (rect.bottom + gap + h <= vh - 16) {
    return { left: clampLeft(rect.left + rect.width / 2 - w / 2), top: rect.bottom + gap, arrow: "top" as const }
  }
  if (rect.top - gap - h >= 16) {
    return { left: clampLeft(rect.left + rect.width / 2 - w / 2), top: rect.top - gap - h, arrow: "bottom" as const }
  }
  return { left: clampLeft(vw / 2 - w / 2), top: clampTop(vh / 2 - h / 2), arrow: null }
}

export function TutorialOverlay({ role, onComplete, steps: stepsProp, groups: groupsProp }: Props) {
  const steps = useMemo(() => stepsProp ?? TUTORIAL_STEPS[role] ?? [], [role, stepsProp])
  const groups = useMemo(() => groupsProp ?? TUTORIAL_GROUPS[role] ?? [], [role, groupsProp])
  const pathname = usePathname()
  const reduceMotion = useReducedMotion()

  const [stepIdx, setStepIdx] = useState(0)
  const [sub, setSub] = useState<Sub>("main")
  const [phase, setPhase] = useState<Phase>("seeking")
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [nudgeKey, setNudgeKey] = useState(0)
  const [confirmSkip, setConfirmSkip] = useState(false)
  const [retryNonce, setRetryNonce] = useState(0)
  const [cardSize, setCardSize] = useState({ w: 360, h: 280 })
  // Overlay murni interaktif: render sesudah mount saja, supaya posisi
  // kartu tidak hydration-mismatch (server tidak tahu lebar layar).
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])

  const cardRef = useRef<HTMLDivElement>(null)
  const targetElRef = useRef<HTMLElement | null>(null)
  const advancingRef = useRef(false)
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const subRef = useRef(sub)
  subRef.current = sub
  const confirmRef = useRef(confirmSkip)
  confirmRef.current = confirmSkip
  /** Snapshot "sudah di halaman tujuan" saat langkah aksi mulai. */
  const alreadyThereRef = useRef<{ step: number; value: boolean }>({ step: -1, value: false })

  const current: TutorialStep | undefined = steps[stepIdx]

  if (current && alreadyThereRef.current.step !== stepIdx) {
    alreadyThereRef.current = {
      step: stepIdx,
      value:
        current.kind === "action" &&
        !!current.expectPath &&
        typeof window !== "undefined" &&
        window.location.pathname === current.expectPath,
    }
  }
  const alreadyThere = alreadyThereRef.current.value

  /** Langkah efektif: aksi menu, sub-langkah expand, atau info. */
  const effective = useMemo(() => {
    if (!current) return null
    if (sub === "expand") {
      return {
        kind: "action" as const,
        selector: expandSelector(),
        actionLabel: expandLabel(),
        title: "Menu-nya di dalam sini",
        description:
          "Menu yang dicari ada di dalam daftar ini. Ketuk tombol yang disorot untuk membukanya — kamu yang mengetuk, sistem yang membaca.",
      }
    }
    if (sub === "menu") {
      return {
        kind: "action" as const,
        selector: `a[href='${current.navigateTo}']`,
        actionLabel: `Ketuk menu ${current.pageLabel ?? "berikutnya"}`,
        title: current.title,
        description: current.description,
      }
    }
    if (current.kind === "action" && !alreadyThere) {
      return {
        kind: "action" as const,
        selector: current.target ?? "",
        actionLabel: current.actionLabel ?? "Ketuk yang disorot",
        title: current.title,
        description: current.description,
      }
    }
    return {
      kind: "info" as const,
      selector: current.target ?? "",
      actionLabel: "",
      title: current.title,
      description:
        current.kind === "action" && alreadyThere
          ? `Kamu sudah berada di halaman ini. ${current.description}`
          : current.description,
    }
    // pathname ikut dibaca supaya label expand menyesuaikan lebar layar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, sub, alreadyThere, pathname])

  const effectiveRef = useRef(effective)
  effectiveRef.current = effective

  const advance = useCallback(() => {
    if (advancingRef.current) return
    advancingRef.current = true
    setSub("main")
    setStepIdx((i) => {
      if (i >= steps.length - 1) {
        // langkah terakhir: selesai (di luar setState agar tidak dobel)
        setTimeout(onComplete, 0)
        return i
      }
      return i + 1
    })
    setTimeout(() => { advancingRef.current = false }, 350)
  }, [steps.length, onComplete])

  const goPrev = useCallback(() => {
    if (advancingRef.current || phaseRef.current === "seeking" || phaseRef.current === "success") return
    setSub("main")
    setStepIdx((i) => Math.max(0, i - 1))
  }, [])

  const nudge = useCallback(() => {
    setNudgeKey((k) => k + 1)
  }, [])

  // ── Kunci scroll halaman selama tutorial ──
  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const blockScroll = (e: Event) => {
      const t = e.target as HTMLElement
      if (cardRef.current?.contains(t)) return
      e.preventDefault()
    }
    window.addEventListener("wheel", blockScroll, { passive: false, capture: true })
    window.addEventListener("touchmove", blockScroll, { passive: false, capture: true })
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener("wheel", blockScroll, { capture: true })
      window.removeEventListener("touchmove", blockScroll, { capture: true })
    }
  }, [])

  // ── Ukur kartu untuk penempatan ──
  useEffect(() => {
    const el = cardRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      // Kartu lama yang sedang exit bisa melaporkan 0 — abaikan,
      // kalau tidak penempatan kartu berikutnya meleset keluar layar.
      if (el.offsetWidth > 0 && el.offsetHeight > 0) {
        setCardSize({ w: el.offsetWidth, h: el.offsetHeight })
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [phase, stepIdx, sub, confirmSkip])

  // ── Mesin pencari target (seeking) ──
  useEffect(() => {
    if (!current || !effective) return
    let cancelled = false
    setNudgeKey(0)
    setPhase("seeking")
    setRect(null)
    targetElRef.current = null

    const startedAt = Date.now()
    let timer: ReturnType<typeof setTimeout> | undefined

    const finishReady = async (el: HTMLElement) => {
      const pre = el.getBoundingClientRect()
      const outOfView =
        pre.top < 72 || pre.bottom > window.innerHeight - 24 ||
        pre.left < 0 || pre.right > window.innerWidth
      if (outOfView) {
        el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center", inline: "nearest" })
        await new Promise((r) => setTimeout(r, TIMING.SCROLL_SETTLE_MS))
      }
      if (cancelled) return
      targetElRef.current = el
      setRect(el.getBoundingClientRect())
      setPhase("ready")
    }

    const tick = () => {
      if (cancelled) return
      const eff = effectiveRef.current
      if (!eff) return
      const elapsed = Date.now() - startedAt
      const path = window.location.pathname

      // Langkah info tanpa target (selamat datang): langsung siap.
      if (eff.kind === "info" && !eff.selector) {
        setPhase("ready")
        return
      }

      // Langkah info di halaman yang belum dibuka: tunggu pathname,
      // kalau timeout tapi menu-nya kelihatan, jadikan langkah aksi.
      if (
        eff.kind === "info" &&
        current.navigateTo &&
        path !== current.navigateTo &&
        subRef.current === "main"
      ) {
        if (elapsed >= TIMING.SEEK_TIMEOUT_MS) {
          if (visibleEl(`a[href='${current.navigateTo}']`)) {
            setSub("menu")
          } else {
            setPhase("missing")
          }
          return
        }
        timer = setTimeout(tick, TIMING.SEEK_POLL_MS)
        return
      }

      const el = eff.selector ? visibleEl(eff.selector) : null
      if (el) {
        void finishReady(el)
        return
      }

      // Menu tersembunyi: target belum ada tapi tombol pembukanya ada
      // -> sub-langkah aksi "Ketuk Lainnya / Menu lainnya".
      if (
        eff.kind === "action" &&
        subRef.current === "main" &&
        elapsed >= TIMING.EXPAND_GRACE_MS &&
        visibleEl(expandSelector())
      ) {
        setSub("expand")
        return
      }

      if (elapsed >= TIMING.SEEK_TIMEOUT_MS) {
        setPhase("missing")
        return
      }
      timer = setTimeout(tick, TIMING.SEEK_POLL_MS)
    }

    tick()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIdx, sub, retryNonce, current?.target, current?.navigateTo])

  // ── Ikuti posisi target (sheet animasi, resize, scroll sistem) ──
  useEffect(() => {
    if (phase !== "ready" && phase !== "success") return
    const update = () => {
      const el = targetElRef.current
      if (el && el.isConnected) setRect(el.getBoundingClientRect())
    }
    const iv = setInterval(update, 100)
    window.addEventListener("resize", update)
    window.addEventListener("scroll", update, true)
    return () => {
      clearInterval(iv)
      window.removeEventListener("resize", update)
      window.removeEventListener("scroll", update, true)
    }
  }, [phase])

  // ── Deteksi klik target + kunci total klik di luar ──
  useEffect(() => {
    const onClickCapture = (e: MouseEvent) => {
      const t = e.target as HTMLElement
      if (cardRef.current?.contains(t)) return
      const eff = effectiveRef.current
      const targetEl = targetElRef.current
      const hitTarget =
        phaseRef.current === "ready" &&
        eff?.kind === "action" &&
        !!targetEl &&
        (t === targetEl || targetEl.contains(t))

      if (hitTarget) {
        // Klik asli user pada target: biarkan jalan (navigasi/sheet),
        // sistem membaca lalu menampilkan sukses singkat.
        setPhase("success")
        const wasExpand = subRef.current === "expand"
        const wasMenu = subRef.current === "menu"
        setTimeout(
          () => {
            if (wasExpand || wasMenu) {
              setSub("main")
              setRetryNonce((n) => n + 1)
            } else {
              advance()
            }
          },
          wasExpand ? TIMING.EXPAND_SUCCESS_MS : TIMING.SUCCESS_MS,
        )
        return
      }

      // Di luar lubang spotlight + kartu: terkunci total.
      e.preventDefault()
      e.stopPropagation()
      if (phaseRef.current === "ready" && eff?.kind === "action") nudge()
    }
    document.addEventListener("click", onClickCapture, true)
    return () => document.removeEventListener("click", onClickCapture, true)
  }, [advance, nudge])

  // ── Keyboard: Tab terkurung, Enter tidak bypass aksi, Escape sadar ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const inCard = !!cardRef.current?.contains(t)
      const onTarget = !!targetElRef.current && (t === targetElRef.current || targetElRef.current.contains(t))

      if (e.key === "Escape") {
        e.preventDefault()
        setConfirmSkip((v) => !v)
        return
      }
      if (confirmRef.current) return

      if (e.key === "Tab") {
        const focusables: HTMLElement[] = []
        if (targetElRef.current && phaseRef.current === "ready") focusables.push(targetElRef.current)
        cardRef.current
          ?.querySelectorAll<HTMLElement>("button:not([disabled])")
          .forEach((b) => focusables.push(b))
        if (!focusables.length) return
        e.preventDefault()
        const idx = focusables.indexOf(document.activeElement as HTMLElement)
        const next = e.shiftKey
          ? focusables[(idx - 1 + focusables.length) % focusables.length]
          : focusables[(idx + 1) % focusables.length]
        next.focus()
        return
      }

      if (["PageDown", "PageUp", "Home", "End"].includes(e.key) && !inCard) {
        e.preventDefault()
        return
      }
      if (e.key === " " && !inCard && !onTarget) {
        e.preventDefault()
        return
      }

      if (phaseRef.current !== "ready") return
      const eff = effectiveRef.current
      if (e.key === "ArrowRight" || e.key === "Enter") {
        if (inCard || onTarget) return // aktivasi asli tombol/target
        e.preventDefault()
        if (eff?.kind === "info") advance()
        else nudge()
      } else if (e.key === "ArrowLeft") {
        if (inCard || onTarget) return
        e.preventDefault()
        goPrev()
      }
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [advance, goPrev, nudge])

  // Fokus awal ke kartu tiap langkah siap (bukan ke target, biar Enter
  // tidak sengaja mengaktifkan target tanpa user memilihnya).
  useEffect(() => {
    if (phase === "ready" || phase === "missing") {
      cardRef.current?.focus({ preventScroll: true })
    }
  }, [phase, stepIdx, sub])

  if (!mounted || !steps.length || !current || !effective) return null

  const isFirst = stepIdx === 0
  const isLast = stepIdx === steps.length - 1
  const progress = ((stepIdx + 1) / steps.length) * 100
  const hasHighlight = !!rect && phase !== "missing"

  let pageLabel = current.pageLabel || ""
  let groupLocalIdx = -1
  let groupLocalLen = 0
  let groupOrdinal = -1
  const realGroups = groups.filter((g) => g.label !== "Selamat Datang")
  for (const g of groups) {
    const idxInG = g.steps.indexOf(current)
    if (idxInG !== -1) {
      if (!pageLabel && g.label !== "Selamat Datang") pageLabel = g.label
      groupLocalIdx = idxInG
      groupLocalLen = g.steps.length
      groupOrdinal = realGroups.indexOf(g)
      break
    }
  }

  // ── Penempatan kartu ──
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280
  const vh = typeof window !== "undefined" ? window.innerHeight : 800
  const isMobile = vw <= 640
  let cardStyle: React.CSSProperties
  let arrow: "left" | "right" | "top" | "bottom" | null = null
  if (isMobile) {
    const targetLow = rect && rect.top > vh * 0.52
    cardStyle = targetLow
      ? {
          left: 12, right: 12,
          bottom: Math.max(12, vh - rect!.top + 12),
          maxHeight: Math.max(180, rect!.top - 24),
        }
      : {
          left: 12, right: 12,
          bottom: "calc(12px + env(safe-area-inset-bottom, 0px))",
          maxHeight: "min(52dvh, 460px)",
        }
  } else if (rect && phase !== "missing") {
    const pos = calcPlacement(rect, cardSize.w, cardSize.h)
    arrow = pos.arrow
    cardStyle = { left: pos.left, top: pos.top, width: 360 }
  } else {
    cardStyle = {
      left: Math.max(16, vw / 2 - 180),
      top: Math.max(16, vh / 2 - cardSize.h / 2),
      width: 360,
    }
  }

  const arrowStyle: React.CSSProperties = {}
  if (arrow === "left") { arrowStyle.left = -7; arrowStyle.top = "50%"; arrowStyle.transform = "translateY(-50%) rotate(45deg)" }
  if (arrow === "right") { arrowStyle.right = -7; arrowStyle.top = "50%"; arrowStyle.transform = "translateY(-50%) rotate(45deg)" }
  if (arrow === "top") { arrowStyle.top = -7; arrowStyle.left = "50%"; arrowStyle.transform = "translateX(-50%) rotate(45deg)" }
  if (arrow === "bottom") { arrowStyle.bottom = -7; arrowStyle.left = "50%"; arrowStyle.transform = "translateX(-50%) rotate(45deg)" }

  const pad = 6
  const hole = rect
    ? {
        top: Math.max(0, rect.top - pad),
        left: Math.max(0, rect.left - pad),
        right: Math.min(vw, rect.right + pad),
        bottom: Math.min(vh, rect.bottom + pad),
      }
    : null

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Tutorial aplikasi">
      {/* Backdrop dengan lubang spotlight yang benar-benar tembus klik */}
      {hasHighlight && hole ? (
        <>
          <div className={styles.backdrop} style={{ top: 0, left: 0, right: 0, height: hole.top }} />
          <div className={styles.backdrop} style={{ top: hole.bottom, left: 0, right: 0, bottom: 0 }} />
          <div className={styles.backdrop} style={{ top: hole.top, left: 0, width: hole.left, height: hole.bottom - hole.top }} />
          <div className={styles.backdrop} style={{ top: hole.top, left: hole.right, right: 0, height: hole.bottom - hole.top }} />
          <div
            className={`${styles.highlight} ${phase === "success" ? styles.highlightSuccess : ""}`}
            style={{ top: hole.top, left: hole.left, width: hole.right - hole.left, height: hole.bottom - hole.top }}
            aria-hidden="true"
          />
          {effective.kind === "action" && phase === "ready" && (
            <div
              className={styles.pointerHint}
              style={{
                top: hole.bottom > vh - 64 ? hole.top - 34 : hole.bottom - 10,
                left: Math.min(vw - 48, Math.max(8, hole.right - 16)),
              }}
              aria-hidden="true"
            >
              <MousePointerClick className="h-6 w-6" />
            </div>
          )}
        </>
      ) : (
        <div className={styles.backdrop} style={{ inset: 0 }} />
      )}

      {/* Kartu quest */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`${stepIdx}-${sub}-${phase === "missing" ? "missing" : "card"}`}
          ref={cardRef}
          tabIndex={-1}
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.98 }}
          animate={
            nudgeKey > 0 && phase === "ready" && effective.kind === "action"
              ? { opacity: 1, y: 0, scale: 1, x: [0, -6, 6, -4, 4, 0] }
              : { opacity: 1, y: 0, scale: 1, x: 0 }
          }
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.99 }}
          transition={{ duration: reduceMotion ? 0.1 : 0.28, ease: [0.22, 1, 0.36, 1] }}
          style={{ position: "fixed", zIndex: 2, ...cardStyle }}
          className={styles.tooltipCard}
          data-tutorial-card="true"
        >
          {arrow && <div className={styles.arrow} style={arrowStyle} aria-hidden="true" />}

          {confirmSkip ? (
            <div className={styles.confirmBox}>
              <h3 className={styles.title}>Lewati tutorial?</h3>
              <p className={styles.desc}>
                Kamu bisa berhenti sekarang. Tutorial tidak akan muncul lagi sesudah dilewati.
              </p>
              <div className={styles.confirmActions}>
                <button type="button" className={styles.prevBtn} onClick={() => setConfirmSkip(false)} autoFocus>
                  Tetap lanjut
                </button>
                <button type="button" className={styles.dangerBtn} onClick={onComplete}>
                  Ya, lewati tutorial
                </button>
              </div>
            </div>
          ) : phase === "missing" ? (
            <div className={styles.confirmBox}>
              <div className={styles.missingIcon} aria-hidden="true">
                <MapPinOff className="h-6 w-6" />
              </div>
              <h3 className={styles.title}>Targetnya belum ketemu</h3>
              <p className={styles.desc}>
                Sistem mencari &ldquo;{current.title}&rdquo;
                {pageLabel ? ` di halaman ${pageLabel}` : ""} tapi belum muncul juga.
                Mungkin halaman belum selesai dimuat.
              </p>
              <div className={styles.confirmActions}>
                <button
                  type="button"
                  className={styles.nextBtn}
                  onClick={() => setRetryNonce((n) => n + 1)}
                >
                  <RotateCcw className="h-4 w-4" /> Coba lagi
                </button>
                <button type="button" className={styles.prevBtn} onClick={advance}>
                  Lewati langkah ini
                </button>
              </div>
              <button type="button" className={styles.skipLink} onClick={() => setConfirmSkip(true)}>
                Lewati tutorial
              </button>
            </div>
          ) : phase === "success" ? (
            <div className={styles.successBox} aria-live="polite">
              <CheckCircle2 className={styles.successIcon} aria-hidden="true" />
              <div>
                <h3 className={styles.title}>Bagus!</h3>
                <p className={styles.desc} style={{ marginBottom: 0 }}>
                  {sub === "expand"
                    ? "Terbuka. Sekarang cari menu yang disorot."
                    : "Sistem sudah membaca ketukanmu. Lanjut ke misi berikutnya…"}
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className={styles.progressBar} aria-hidden="true">
                <div className={styles.progressFill} style={{ width: `${progress}%` }} />
              </div>
              <div className={styles.header}>
                <div className={styles.dots} aria-hidden="true">
                  {realGroups.map((g, i) => (
                    <span
                      key={g.label}
                      className={`${styles.dot} ${i === groupOrdinal ? styles.dotActive : i < groupOrdinal ? styles.dotDone : styles.dotInactive}`}
                      title={g.label}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmSkip(true)}
                  className={styles.closeBtn}
                  aria-label="Lewati tutorial"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className={styles.body}>
                {pageLabel && (
                  <div className={styles.pageLabel}>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    Misi {pageLabel}
                    {groupOrdinal !== -1 && (
                      <span className={styles.pageLabelSub}>
                        Halaman {groupOrdinal + 1}/{realGroups.length}
                        {groupLocalLen > 1 ? ` · bagian ${groupLocalIdx + 1}/${groupLocalLen}` : ""}
                      </span>
                    )}
                  </div>
                )}
                <h3 className={styles.title}>{effective.title}</h3>
                <p className={styles.desc}>{effective.description}</p>

                {effective.kind === "action" ? (
                  <div className={styles.actionHint} aria-live="polite">
                    <MousePointerClick className={styles.actionHintIcon} aria-hidden="true" />
                    <span>
                      <strong>{effective.actionLabel}</strong>
                      <span className={styles.actionHintSub}>
                        {nudgeKey > 0
                          ? "Yang lain terkunci dulu — ketuk yang disorot ya."
                          : "Ketuk sendiri yang disorot, sistem otomatis membaca."}
                      </span>
                    </span>
                  </div>
                ) : null}

                <div className={styles.counter}>
                  Langkah {stepIdx + 1} dari {steps.length}
                </div>
              </div>

              <div className={styles.actions}>
                <button type="button" onClick={() => setConfirmSkip(true)} className={styles.skipBtn}>
                  <SkipForward className="h-4 w-4" aria-hidden="true" /> Lewati
                </button>
                <div className={styles.actionsRight}>
                  {!isFirst && (
                    <button type="button" onClick={goPrev} className={styles.prevBtn} disabled={phase !== "ready"}>
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Kembali
                    </button>
                  )}
                  {effective.kind === "info" && (
                    <button type="button" onClick={advance} className={styles.nextBtn} disabled={phase !== "ready"}>
                      {isLast ? "Selesai" : "Lanjut"}
                      {!isLast && <ChevronRight className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </motion.div>
      </AnimatePresence>

      {phase === "seeking" && (
        <div className={styles.seekingPill} aria-live="polite">
          <span className={styles.spinner} aria-hidden="true" />
          Menyiapkan misi berikutnya…
        </div>
      )}
    </div>
  )
}
