import {
  SkeletonPage,
  PageHeaderSkeleton,
  Skeleton,
  StatCardsSkeleton,
  TableSkeleton,
} from "@/components/ui/Skeleton";

/** Skeleton meniru layout halaman tujuan; nav dari layout tetap tampil. */
export default function DashboardLoading() {
  return (
    <SkeletonPage label="Memuat dashboard…">
      {/* Segmen ini di atas layout peran: sidebar belum tampil, jadi
          kerangka shell ikut digambar supaya tidak layout-shift. */}
      <div className="flex min-h-dvh w-full min-w-0">
        <div className="hidden w-64 shrink-0 flex-col gap-3 p-5 lg:flex" aria-hidden="true">
          <Skeleton className="h-10 w-40" />
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
        <div className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-5">
            <PageHeaderSkeleton />
            <StatCardsSkeleton count={4} />
            <TableSkeleton rows={5} cols={4} />
          </div>
        </div>
      </div>
    </SkeletonPage>
  );
}
