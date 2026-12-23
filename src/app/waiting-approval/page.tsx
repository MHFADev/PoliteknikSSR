import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  Clock,
} from "@coolicons/react";
import { LogoutButton } from "./LogoutButton";

export default async function WaitingApprovalPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, approved")
    .eq("id", user.id)
    .single();

  if (profile?.approved) {
    if (profile.role === "siswa") redirect("/dashboard/siswa");
    if (profile.role === "pembimbing") redirect("/dashboard/pembimbing");
    redirect("/dashboard/admin");
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4" style={{ backgroundColor: "var(--bg-muted, #F0F0F0)" }}>
      <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-8 text-center">
        <div className="mx-auto w-14 h-14 rounded-full bg-amber-100 flex items-center justify-center mb-4">
          <Clock className="w-7 h-7 text-amber-500" />
        </div>
        <h1 className="text-lg font-bold text-gray-900 mb-2">Menunggu Persetujuan</h1>
        <p className="text-sm text-gray-500 mb-6 leading-relaxed">
          Akun Anda belum disetujui admin. Silakan tunggu persetujuan atau hubungi admin untuk mempercepat proses.
        </p>
        <LogoutButton />
      </div>
    </main>
  );
}
