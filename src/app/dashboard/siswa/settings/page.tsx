export const dynamic = "force-dynamic";

import { createDbClient } from "@/lib/db/table";
import { SettingsForm } from "@/components/profile/SettingsForm";
import { MentorSelector } from "@/components/siswa/MentorSelector";
import { getSessionUser } from "@/lib/auth/session";

export default async function SiswaSettingsPage() {
  const db = createDbClient();
  const user = await getSessionUser();

  const { data: profile } = await db
    .from("profiles")
    .select("jurusan_id")
    .eq("id", user!.id)
    .single();

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="mb-4 sm:mb-6">
        <h1 className="text-xl font-bold text-ink sm:text-2xl">Pengaturan</h1>
        <p className="text-sm text-ink-muted">
          Sesuaikan pengalaman aplikasi sesuai preferensi kamu.
        </p>
      </div>

      <div className="mb-4 sm:mb-6">
        <MentorSelector studentJurusanId={profile?.jurusan_id} profileMode />
      </div>

      <SettingsForm role="siswa" />
    </div>
  );
}