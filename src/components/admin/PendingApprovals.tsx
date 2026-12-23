"use client";

/**
 * PendingApprovals — Daftar user yang menunggu persetujuan Admin
 * ================================================================
 * Client component yang menampilkan user-user dengan status belum disetujui
 * (approved !== true). Admin dapat menyetujui atau menolak pendaftaran.
 *
 * Alur:
 * 1. Terima daftar pendingUsers sebagai props (dari server component)
 * 2. Tampilkan setiap user dengan info nama, email, role, tanggal daftar
 * 3. Tombol "Setujui" → panggil approveUser server action
 * 4. Tombol "Tolak" → panggil rejectUser server action
 * 5. Setelah sukses, refresh halaman via router.refresh()
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CircleCheck as CheckCircle,
  CircleClose as XCircle,
} from "@coolicons/react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { toast } from "@/components/ui/Toast";
import { Badge } from "@/components/ui/Badge";
import { approveUser, rejectUser } from "@/actions/admin";
import styles from "@/styles/components/admin/PendingApprovals.module.css";

/** Tipe data user yang menunggu persetujuan */
interface PendingUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  createdAt: string;
}

export function PendingApprovals({ pendingUsers }: { pendingUsers: PendingUser[] }) {
  const router = useRouter();

  /** ID user yang sedang diproses (loading state) */
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  /** Pesan error global jika aksi gagal */
  const [error, setError] = useState<string | null>(null);

  /** User yang menunggu konfirmasi penolakan (tolak = hapus akun) */
  const [rejectTarget, setRejectTarget] = useState<PendingUser | null>(null);

  /**
   * handleAction — Proses aksi setujui / tolak
   * @param action - "approve" atau "reject"
   * @param userId - ID target user
   */
  async function handleAction(action: "approve" | "reject", user: PendingUser) {
    if (submittingId) return;
    setSubmittingId(user.id);
    setError(null);

    try {
      const result =
        action === "approve" ? await approveUser(user.id) : await rejectUser(user.id);

      if (!result.success) {
        setError(result.message);
        toast(result.message, "error");
        return;
      }

      toast(
        action === "approve"
          ? `Pendaftaran ${user.fullName} disetujui.`
          : `Pendaftaran ${user.fullName} ditolak dan akunnya dihapus.`,
      );
      setRejectTarget(null);
      router.refresh();
    } catch {
      setError("Aksi gagal. Periksa koneksi lalu coba lagi.");
      toast("Aksi gagal. Periksa koneksi lalu coba lagi.", "error");
    } finally {
      setSubmittingId(null);
    }
  }

  /**
   * roleBadgeTone — Pilih warna badge berdasarkan role
   */
  function roleBadgeTone(role: string) {
    switch (role) {
      case "admin":
        return "danger" as const;
      case "pembimbing":
        return "success" as const;
      default:
        return "neutral" as const;
    }
  }

  // --- Filter out garbage names (random strings, UUIDs) ---
  const cleanUsers = pendingUsers.filter((u) => {
    const name = u.fullName;
    const isClean = name !== "—" && name.length < 30 && !/^[A-Za-z0-9+/=_-]{20,}$/.test(name);
    return isClean;
  });

  // --- Empty state ---
  if (cleanUsers.length === 0) {
    return <p className={styles.empty}>Tidak ada pendaftaran menunggu persetujuan.</p>;
  }

  return (
    <div className={styles.section}>
      {/* Pesan error global */}
      {error && <p className={styles.error}>{error}</p>}

      {/* Daftar user menunggu persetujuan */}
      {cleanUsers.map((user) => {
        const isLoading = submittingId === user.id;
        const isDisabled = submittingId !== null;

        return (
          <div key={user.id} className={styles.item}>
            {/* Informasi user */}
            <div className={styles.itemInfo}>
              <span className={styles.itemName}>{user.fullName}</span>
              <span className={styles.itemEmail}>{user.email}</span>
              <div className={styles.itemMeta}>
                <Badge tone={roleBadgeTone(user.role)} size="sm">
                  {user.role}
                </Badge>
                <span className={styles.itemDate}>
                  {new Date(user.createdAt).toLocaleDateString("id-ID")}
                </span>
              </div>
            </div>

            {/* Tombol aksi */}
            <div className={styles.itemActions}>
              <Button
                size="sm"
                variant="teal"
                isLoading={isLoading}
                disabled={isDisabled}
                onClick={() => handleAction("approve", user)}
              >
                <CheckCircle className="h-4 w-4" />
                Setujui
              </Button>

              <Button
                size="sm"
                variant="danger"
                isLoading={isLoading}
                disabled={isDisabled}
                onClick={() => setRejectTarget(user)}
              >
                <XCircle className="h-4 w-4" />
                Tolak
              </Button>
            </div>
          </div>
        );
      })}

      <ConfirmDialog
        open={!!rejectTarget}
        onClose={() => !submittingId && setRejectTarget(null)}
        onConfirm={() => rejectTarget && handleAction("reject", rejectTarget)}
        title="Tolak Pendaftaran"
        message={`Tolak pendaftaran ${rejectTarget?.fullName ?? ""} (${rejectTarget?.email ?? ""})? Akunnya akan dihapus permanen.`}
        confirmLabel="Ya, tolak & hapus"
        variant="danger"
        loading={!!submittingId}
      />
    </div>
  );
}
