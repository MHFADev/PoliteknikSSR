/**
 * Badge — Label kecil dengan 12 warna tone
 * ==========================================
 * Mendukung Skylearn (8 tone) dan Flip7 (4 tone) dengan 2 ukuran.
 *
 * Cara pakai:
 *   <Badge tone="success">Aktif</Badge>
 *   <Badge tone="gold" size="sm">Premium</Badge>
 */

import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Tipe
// ---------------------------------------------------------------------------

type SkylearnTone =
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "sky"
  | "leaf"
  | "sun"
  | "berry"
  | "ink";
type Flip7Tone = "teal" | "gold" | "coral" | "cream";
type Tone = SkylearnTone | Flip7Tone | "libur" | "event";

const skylearnToneClasses: Record<SkylearnTone, string> = {
  neutral: "bg-slate-100 text-slate-700",
  success: "bg-green-100 text-green-800",
  warning: "bg-amber-100 text-amber-800",
  danger: "bg-red-100 text-red-800",
  sky: "bg-[#dbeafe] text-[#1d4ed8]",
  leaf: "bg-emerald-100 text-emerald-800",
  sun: "bg-amber-100 text-amber-800",
  berry: "bg-purple-100 text-purple-800",
  ink: "bg-slate-200 text-slate-800",
};

const flip7ToneClasses: Record<Flip7Tone, string> = {
  teal: "bg-teal-50 text-teal-900",
  gold: "bg-amber-100 text-amber-900",
  coral: "bg-orange-100 text-orange-900",
  cream: "bg-amber-50 text-teal-900",
};

interface BadgeProps {
  tone?: Tone;
  children: React.ReactNode;
  size?: "sm" | "md";
  className?: string;
}

// ---------------------------------------------------------------------------
// Komponen
// ---------------------------------------------------------------------------

export function Badge({
  tone = "neutral",
  children,
  size = "md",
  className,
}: BadgeProps) {
  const statusToneClasses: Record<string, string> = {
    libur: "bg-[#f5f3ff] text-[#6d28d9]",
    event: "bg-[#eef2ff] text-[#4338ca]",
  };
  const isFlip7Tone = ["teal", "gold", "coral", "cream"].includes(tone);
  const toneClasses = isFlip7Tone
    ? flip7ToneClasses[tone as Flip7Tone]
    : statusToneClasses[tone] ?? skylearnToneClasses[tone as SkylearnTone];

  const sizeClasses =
    size === "sm" ? "px-2 py-0.5 text-xs" : "px-3 py-1 text-sm";
  const borderRadius = isFlip7Tone
    ? "rounded-full"
    : "rounded-full";

  return (
    <span
      className={cn(
        "inline-flex items-center font-medium",
        sizeClasses,
        borderRadius,
        toneClasses,
        className,
      )}
    >
      {children}
    </span>
  );
}
