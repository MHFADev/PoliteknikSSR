import {
  SkeletonPage,
  PageHeaderSkeleton,
  StatCardsSkeleton,
  ToolbarSkeleton,
  TableSkeleton,
} from "@/components/ui/Skeleton";

/** Skeleton meniru layout halaman tujuan; nav dari layout tetap tampil. */
export default function PembimbingSertifikatLoading() {
  return (
    <SkeletonPage label="Memuat sertifikat dan rekap nilai…">
      <PageHeaderSkeleton action />
      <StatCardsSkeleton count={4} />
      <ToolbarSkeleton controls={2} />
      <TableSkeleton rows={7} cols={5} />
    </SkeletonPage>
  );
}
