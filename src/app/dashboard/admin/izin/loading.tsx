import {
  SkeletonPage,
  PageHeaderSkeleton,
  StatCardsSkeleton,
  CardListSkeleton,
} from "@/components/ui/Skeleton";

/** Skeleton meniru layout halaman tujuan; nav dari layout tetap tampil. */
export default function AdminIzinLoading() {
  return (
    <SkeletonPage label="Memuat data izin…">
      <PageHeaderSkeleton />
      <StatCardsSkeleton count={3} />
      <CardListSkeleton count={5} />
    </SkeletonPage>
  );
}
