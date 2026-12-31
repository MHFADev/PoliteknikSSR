export const dynamic = "force-dynamic";

import { createDbClient } from "@/lib/db/table";
import { requireCaller, getReviewScopeIds } from "@/lib/auth/guard";
import { PendingLeaveApprovals } from "@/components/izin/LeaveApprovalModal";
import styles from "@/styles/pages/dashboard/pembimbing/Izin.module.css";

export default async function PembimbingIzinPage() {
  const db = createDbClient();

  const caller = await requireCaller();
  const scopeIds = caller ? await getReviewScopeIds(caller) : [];

  let query = db
    .from("leave_requests")
    .select(
      "id, type, reason, start_date, end_date, proof_url, student:profiles!leave_requests_student_id_fkey(full_name, identity_number, avatar_url)"
    )
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  // Neon tanpa RLS: pembimbing hanya melihat izin bimbingannya.
  if (scopeIds) query = query.in("student_id", scopeIds.length ? scopeIds : ["-"]);
  const { data } = await query;

  return (
    <div className={styles.pageContainer}>
      <div className={styles.pageHeader}>
        <h1>Persetujuan Izin</h1>
        <p>Tinjau dan proses pengajuan izin siswa bimbinganmu.</p>
      </div>

      <div>
        <PendingLeaveApprovals initialRequests={(data as any) ?? []} />
      </div>
    </div>
  );
}
