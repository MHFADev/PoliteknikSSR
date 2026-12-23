import {
  SkeletonPage,
  PageHeaderSkeleton,
  StatCardsSkeleton,
  CardListSkeleton,
} from "@/components/ui/Skeleton";

/** Skeleton meniru layout halaman tujuan; nav dari layout tetap tampil. */
export default function PembimbingIzinLoading() {
  return (
    <SkeletonPage label="Memuat persetujuan izin…">
      <PageHeaderSkeleton />
      <StatCardsSkeleton count={3} />
      <CardListSkeleton count={5} />
    </SkeletonPage>
  );
}
