import {
  SkeletonPage,
  PageHeaderSkeleton,
  FormSkeleton,
  CardListSkeleton,
} from "@/components/ui/Skeleton";

/** Skeleton meniru layout halaman tujuan; nav dari layout tetap tampil. */
export default function KegiatanHarianLoading() {
  return (
    <SkeletonPage label="Memuat kegiatan harian…">
      <PageHeaderSkeleton />
      <FormSkeleton fields={3} />
      <CardListSkeleton count={4} />
    </SkeletonPage>
  );
}
