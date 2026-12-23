import {
  SkeletonPage,
  PageHeaderSkeleton,
  StatCardsSkeleton,
  CardGridSkeleton,
  TableSkeleton,
} from "@/components/ui/Skeleton";

/** Skeleton meniru layout halaman tujuan; nav dari layout tetap tampil. */
export default function AdminLoading() {
  return (
    <SkeletonPage label="Memuat dashboard admin…">
      <PageHeaderSkeleton />
      <StatCardsSkeleton count={5} />
      <CardGridSkeleton count={2} />
      <TableSkeleton rows={5} cols={4} />
    </SkeletonPage>
  );
}
