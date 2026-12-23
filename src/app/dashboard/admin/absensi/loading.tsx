import {
  SkeletonPage,
  PageHeaderSkeleton,
  StatCardsSkeleton,
  ToolbarSkeleton,
  TableSkeleton,
} from "@/components/ui/Skeleton";

/** Skeleton meniru layout halaman tujuan; nav dari layout tetap tampil. */
export default function AdminAbsensiLoading() {
  return (
    <SkeletonPage label="Memuat rekap absensi…">
      <PageHeaderSkeleton />
      <StatCardsSkeleton count={3} />
      <ToolbarSkeleton controls={3} />
      <TableSkeleton rows={7} cols={5} />
    </SkeletonPage>
  );
}
