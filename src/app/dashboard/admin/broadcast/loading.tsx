import {
  SkeletonPage,
  PageHeaderSkeleton,
  FormSkeleton,
  CardListSkeleton,
} from "@/components/ui/Skeleton";

/** Skeleton meniru layout halaman tujuan; nav dari layout tetap tampil. */
export default function BroadcastLoading() {
  return (
    <SkeletonPage label="Memuat broadcast pengumuman…">
      <PageHeaderSkeleton />
      <FormSkeleton fields={2} />
      <CardListSkeleton count={4} />
    </SkeletonPage>
  );
}
