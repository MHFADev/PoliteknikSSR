// ============================================================
// SiswaLayout — Layout wrapper untuk semua halaman siswa
// ============================================================
// Bertanggung jawab untuk:
// 1. Autentikasi — redirect ke /login jika tidak ada session
// 2. Sidebar & MobileNav — navigasi dengan nama & avatar user
// 3. Main content area — padding & scroll behavior
//
// Layout ini dibungkus oleh Next.js App Router untuk semua
// rute di bawah /dashboard/siswa/*.
// ============================================================

import { redirect } from "next/navigation";
import { createDbClient } from "@/lib/db/table";
import { Sidebar } from "@/components/layout/Sidebar";
import { MobileNav } from "@/components/layout/MobileNav";
import { NotificationProvider } from "@/components/layout/NotificationProvider";
import { RealtimeClock } from "@/components/RealtimeClock";
import { StudentDocumentPopup } from "@/components/StudentDocumentPopup";
import { BlockedWatcher } from "@/components/BlockedWatcher";
import { dashboardPathForRole } from "@/lib/auth/guard-rules";
import { getSessionUser } from "@/lib/auth/session";
import { getCallerProfile } from "@/lib/auth/guard";
import { effectivePermissions } from "@/lib/auth/permissions";

export default async function SiswaLayout({ children }: { children: React.ReactNode }) {
  const db = createDbClient();

  const user = await getSessionUser();
  if (!user) redirect("/api/auth/session-ended");

  const { data: profile } = await db
    .from("profiles")
    .select("full_name, role, avatar_url, approved")
    .eq("id", user.id)
    .single();
    
  // Otorisasi dari profiles: belum approved -> ruang tunggu;
  // role bukan siswa -> dashboard sesuai role-nya.
  if (!profile || profile.approved !== true) redirect("/waiting-approval");
  if (profile.role !== "siswa") redirect(dashboardPathForRole(profile.role));
  const callerProfile = await getCallerProfile(user.id);
  const permissions = effectivePermissions(profile.role, (callerProfile as any)?.custom_permissions ?? null);
  return (
    /* 🔥 Layout utama — bg pake var() biar otomatis ngikut mode gelap/terang */
    <NotificationProvider>
      <div className="flex min-h-dvh flex-col lg:flex-row">
        <BlockedWatcher />
        <StudentDocumentPopup />
        <Sidebar role="siswa" fullName={profile?.full_name ?? "Siswa"} avatarUrl={profile?.avatar_url ?? null} permissions={permissions} />
        <MobileNav role="siswa" fullName={profile?.full_name ?? "Siswa"} avatarUrl={profile?.avatar_url ?? null} permissions={permissions} />

        <main className="flex-1 min-w-0 overflow-x-clip overflow-y-auto max-w-full" style={{ backgroundColor: "var(--bg-muted, #F0F0F0)" }}>
          <div className="flex items-center justify-end px-3 sm:px-6 lg:px-8 py-1 lg:py-2">
            <RealtimeClock />
          </div>
          <div className="mx-auto w-full max-w-[1280px] px-3 pb-[calc(88px+env(safe-area-inset-bottom,0px))] sm:px-6 lg:px-8 lg:pb-8">
            {children}
          </div>
        </main>
      </div>
    </NotificationProvider>
  );
}
