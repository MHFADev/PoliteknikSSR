import {
  SkeletonPage,
  BannerSkeleton,
  PageHeaderSkeleton,
  CardGridSkeleton,
  CardListSkeleton,
} from "@/components/ui/Skeleton";

/** Skeleton meniru layout halaman tujuan; nav dari layout tetap tampil. */
export default function SiswaAbsensiLoading() {
  return (
    <SkeletonPage label="Memuat absensi QR…">
      <PageHeaderSkeleton />
      <BannerSkeleton />
      <CardGridSkeleton count={2} />
      <CardListSkeleton count={4} />
    </SkeletonPage>
  );
}
