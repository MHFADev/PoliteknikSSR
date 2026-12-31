export const dynamic = "force-dynamic";

import { createDbClient } from "@/lib/db/table";
import { requireCaller, getReviewScopeIds } from "@/lib/auth/guard";
import { LogbookReviewList } from "@/components/logbook/LogbookGradeModal";
import styles from "@/styles/pages/dashboard/pembimbing/Logbook.module.css";

export default async function PembimbingLogbookPage() {
  const db = createDbClient();
  const caller = await requireCaller();
  const scopeIds = caller ? await getReviewScopeIds(caller) : [];

  let query = db
    .from("logbook_entries")
    .select(
      "id, entry_date, content, grade, feedback, photo_url, student:profiles!logbook_entries_student_id_fkey(full_name, avatar_url)"
    )
    .order("entry_date", { ascending: false })
    .limit(50);
  // Neon tanpa RLS: pembimbing hanya melihat logbook bimbingannya.
  if (scopeIds) query = query.in("student_id", scopeIds.length ? scopeIds : ["-"]);
  const { data } = await query;

  return (
    <div className={styles.pageContainer}>
      <div className={styles.pageHeader}>
        <h1>Penilaian Logbook</h1>
        <p>Review dan beri nilai logbook siswa bimbinganmu.</p>
      </div>

      <div>
        <LogbookReviewList initialEntries={(data as any) ?? []} />
      </div>
    </div>
  );
}
