export const dynamic = "force-dynamic";

import { getStudentUploadsForStaff } from "@/actions/uploads";
import { StaffUploadList } from "@/components/uploads/UploadManager";

export default async function AdminUploadSiswaPage() {
  const uploads = await getStudentUploadsForStaff();
  return <StaffUploadList uploads={uploads} scopeLabel="Semua siswa PKL." />;
}
