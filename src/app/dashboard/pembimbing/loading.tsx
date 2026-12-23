import {
  SkeletonPage,
  PageHeaderSkeleton,
  StatCardsSkeleton,
  CardGridSkeleton,
  CardListSkeleton,
} from "@/components/ui/Skeleton";

/** Skeleton meniru layout halaman tujuan; nav dari layout tetap tampil. */
export default function PembimbingLoading() {
  return (
    <SkeletonPage label="Memuat dashboard pembimbing…">
      <PageHeaderSkeleton />
      <StatCardsSkeleton count={4} />
      <CardGridSkeleton count={2} />
      <CardListSkeleton count={3} />
    </SkeletonPage>
  );
}
