/**
 * Icon — sistem icon tunggal aplikasi (coolicons, MIT).
 * Referensi style: Figma Community "coolicons | 2,000+ free icons"
 * (file tidak bisa diakses Figma MCP; set yang sama dipakai lewat
 * paket resmi @coolicons/react 5.6.0, grid 24, stroke 2).
 *
 * Aturan style (jangan campur):
 * - UI/aksi kecil (tombol, chevron, close, menu, form, status):
 *   Line Regular dari "@coolicons/react".
 * - Navigasi + stat/fitur: Duotone Round dari
 *   "@coolicons/react/duotone/round" (alias lokal berakhiran Duo).
 *   State aktif dibedakan pill + label, bukan warna saja.
 * - Import per icon langsung dari paket (tree-shaking); jangan
 *   import katalog utuh, jangan pakai lucide-react lagi.
 * - Ukuran token className h-4 (16) / h-5 (20) / h-6 (24);
 *   dekoratif aria-hidden bawaan paket, tombol icon-only wajib
 *   aria-label. Target sentuh tombol tetap >= 44px.
 *
 * Mapping nama lama (gaya lucide) -> nama coolicons, hanya yang
 * berbeda; sisanya nama sama persis:
 * AlertCircle -> CircleWarning
 * AlertTriangle -> TriangleWarning
 * Ban -> CircleSlash
 * BarChart3 -> ChartBarVertical
 * CheckCircle -> CircleCheck
 * CheckCircle2 -> CircleCheck
 * Edit -> Pencil
 * FileClock -> FileClockCorner
 * FileDown -> FileDownload
 * Info -> CircleInfo
 * KeyRound -> Key
 * LayoutDashboard -> Dashboard
 * Lightbulb -> Bulb
 * Loader2 -> Spinner
 * LocateFixed -> Navigation
 * Maximize -> Expand
 * MousePointerClick -> CursorClick
 * NotebookPen -> Notebook
 * RefreshCw -> Reload
 * RotateCcw -> RotateLeft
 * Send -> PaperPlane
 * Smartphone -> Mobile
 * Trash2 -> Trash
 * UploadCloud -> CloudUpload
 * UserCircle -> CircleUser
 * UserCog -> UserSettingsCorner
 * UserX -> UserCloseCorner
 * XCircle -> CircleClose
 */
import type { ComponentType } from "react";
import type { IconProps } from "@coolicons/react";

export type AppIcon = ComponentType<IconProps>;
export type { IconProps };
