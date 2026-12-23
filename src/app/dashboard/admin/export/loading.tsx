import {
  SkeletonPage,
  PageHeaderSkeleton,
  ToolbarSkeleton,
  CardGridSkeleton,
} from "@/components/ui/Skeleton";

/** Skeleton meniru layout halaman tujuan; nav dari layout tetap tampil. */
export default function ExportLoading() {
  return (
    <SkeletonPage label="Memuat ekspor data…">
      <PageHeaderSkeleton />
      <ToolbarSkeleton controls={3} />
      <CardGridSkeleton count={3} />
    </SkeletonPage>
  );
}
