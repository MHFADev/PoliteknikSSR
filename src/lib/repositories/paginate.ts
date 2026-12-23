/*
 * paginate.ts — Ambil semua baris melewati batas max-rows PostgREST.
 * ===================================================================
 * Supabase/PostgREST memotong hasil select pada max-rows (default
 * 1000) TANPA error: daftar "ambil semua" diam-diam terpotong begitu
 * data melewati batas itu. Helper ini mengambil per halaman 1000
 * baris sampai halaman terakhir tidak penuh.
 *
 * Biaya: selama data <= 1000 baris tetap tepat 1 query (sama seperti
 * sebelumnya); query tambahan hanya bila data memang lebih besar —
 * yang sebelumnya terpotong. Batas keras 50 halaman (50.000 baris)
 * mencegah loop tak berujung; urutan query pemanggil harus stabil
 * (order by) agar halaman tidak tumpang tindih.
 */

const PAGE_SIZE = 1000;
const MAX_PAGES = 50;

export async function fetchAllRows<T>(
  buildQuery: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const { data, error } = await buildQuery(from, from + PAGE_SIZE - 1);
    if (error || !data || data.length === 0) break;
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return rows;
}
