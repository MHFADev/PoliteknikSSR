import {
  SkeletonPage,
  PageHeaderSkeleton,
  CalendarSkeleton,
} from "@/components/ui/Skeleton";

/** Skeleton meniru layout halaman tujuan; nav dari layout tetap tampil. */
export default function AdminKalenderLoading() {
  return (
    <SkeletonPage label="Memuat kalender PKL…">
      <PageHeaderSkeleton action />
      <CalendarSkeleton />
    </SkeletonPage>
  );
}
