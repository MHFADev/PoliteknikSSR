import {
  SkeletonPage,
  BannerSkeleton,
  PageHeaderSkeleton,
  StatCardsSkeleton,
  CardListSkeleton,
} from "@/components/ui/Skeleton";

/** Skeleton meniru layout halaman tujuan; nav dari layout tetap tampil. */
export default function SiswaLoading() {
  return (
    <SkeletonPage label="Memuat dashboard siswa…">
      <PageHeaderSkeleton />
      <BannerSkeleton />
      <StatCardsSkeleton count={3} />
      <CardListSkeleton count={3} />
    </SkeletonPage>
  );
}
