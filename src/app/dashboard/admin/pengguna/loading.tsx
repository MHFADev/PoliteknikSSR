import {
  SkeletonPage,
  PageHeaderSkeleton,
  ToolbarSkeleton,
  TableSkeleton,
} from "@/components/ui/Skeleton";

/** Skeleton meniru layout halaman tujuan; nav dari layout tetap tampil. */
export default function PenggunaLoading() {
  return (
    <SkeletonPage label="Memuat data pengguna…">
      <PageHeaderSkeleton action />
      <ToolbarSkeleton controls={3} />
      <TableSkeleton rows={7} cols={5} />
    </SkeletonPage>
  );
}
