export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { getMyUploads } from "@/actions/uploads";
import { UploadManager } from "@/components/uploads/UploadManager";
import { isUploadCategory } from "@/lib/uploads";

export default async function SiswaUploadPage({ params }: { params: { kategori: string } }) {
  if (!isUploadCategory(params.kategori)) notFound();
  const uploads = await getMyUploads(params.kategori);
  return <UploadManager category={params.kategori} uploads={uploads} />;
}
