export const dynamic = "force-dynamic";

import { createDbClient } from "@/lib/db/table";
import { LeaveRequestForm } from "@/components/izin/LeaveRequestForm";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDate } from "@/lib/utils";
import styles from "@/styles/pages/dashboard/siswa/Izin.module.css";
import { getSessionUser } from "@/lib/auth/session";

const STATUS_TONE = {
  pending: "warning",
  disetujui: "success",
  ditolak: "danger",
} as const;
const STATUS_LABEL: Record<string, string> = { pending: "Menunggu", disetujui: "Disetujui", ditolak: "Ditolak" };


export default async function SiswaIzinPage() {
  const db = createDbClient();
  const user = await getSessionUser();

  const { data: history } = await db
    .from("leave_requests")
    .select("*")
    .eq("student_id", user!.id)
    .order("created_at", { ascending: false });

  return (
    <div className={styles.pageContainer}>
      <div className={styles.pageHeader}>
        <h1>Pengajuan Izin</h1>
        <p>Ajukan izin, sakit, atau cuti selama masa PKL.</p>
      </div>

      <div className={styles.formGrid}>
        <div data-tour="izin-form">
          <LeaveRequestForm />
        </div>

        <Card data-tour="izin-history">
          <CardHeader title="Riwayat Pengajuan" />
          <div className={styles.historyList}>
            {history && history.length > 0 ? (
              history.map((req) => (
                <div key={req.id} className={styles.historyItem}>
                  <div className={styles.historyItemHeader}>
                    <StatusBadge status={req.type} />
                    <Badge tone={STATUS_TONE[req.status as keyof typeof STATUS_TONE]}>{STATUS_LABEL[req.status] ?? req.status}</Badge>
                  </div>
                  <p className={styles.historyItemDate}>
                    {formatDate(req.start_date)} – {formatDate(req.end_date)}
                  </p>
                  <p className={styles.historyItemReason}>{req.reason}</p>
                  {req.review_note && (
                    <p className={styles.historyItemNote}>Catatan: {req.review_note}</p>
                  )}
                </div>
              ))
            ) : (
              <p className={styles.emptyState}>Belum ada pengajuan. Isi formulir di samping untuk mengajukan izin, sakit, atau cuti.</p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
