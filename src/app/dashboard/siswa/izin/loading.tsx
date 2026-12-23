import {
  SkeletonPage,
  PageHeaderSkeleton,
  FormSkeleton,
  CardListSkeleton,
} from "@/components/ui/Skeleton";

/** Skeleton meniru layout halaman tujuan; nav dari layout tetap tampil. */
export default function SiswaIzinLoading() {
  return (
    <SkeletonPage label="Memuat pengajuan izin…">
      <PageHeaderSkeleton />
      <FormSkeleton fields={3} />
      <CardListSkeleton count={4} />
    </SkeletonPage>
  );
}
