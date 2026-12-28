// ============================================================
// AdminLayout — Layout wrapper untuk semua halaman admin
// ============================================================
// Bertanggung jawab untuk:
// 1. Autentikasi — redirect ke /login jika tidak ada session
// 2. Sidebar & MobileNav — navigasi dengan nama & avatar user
// 3. Main content area — padding & scroll behavior
//
// Layout ini dibungkus oleh Next.js App Router untuk semua
// rute di bawah /dashboard/admin/*.
// ============================================================

import { redirect } from "next/navigation";
import { createDbClient } from "@/lib/db/table";
import { Sidebar } from "@/components/layout/Sidebar";
import { MobileNav } from "@/components/layout/MobileNav";
import { NotificationProvider } from "@/components/layout/NotificationProvider";
import { RealtimeClock } from "@/components/RealtimeClock";
import { BlockedWatcher } from "@/components/BlockedWatcher";
import { dashboardPathForRole } from "@/lib/auth/guard-rules";
import { getSessionUser } from "@/lib/auth/session";
import { getCallerProfile } from "@/lib/auth/guard";
import { effectivePermissions } from "@/lib/auth/permissions";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const db = createDbClient();

  const user = await getSessionUser();
  if (!user) redirect("/login");

  const { data: profile } = await db
    .from("profiles")
    .select("full_name, role, avatar_url, approved")
    .eq("id", user.id)
    .single();

  // Otorisasi dari profiles (bukan metadata, bukan sekadar login):
  // belum approved -> ruang tunggu; role bukan admin tier -> dashboard-nya.
  if (!profile || profile.approved !== true) redirect("/waiting-approval");
  if (!["admin", "owner", "root"].includes(profile.role)) {
    redirect(dashboardPathForRole(profile.role));
  }

  const userRole = profile.role as "admin" | "owner" | "root";

  const callerProfile = await getCallerProfile(user.id);
  const permissions = effectivePermissions(profile.role, (callerProfile as any)?.custom_permissions ?? null);
  return (
    /* 🔥 Layout — bg pake var() biar otomatis ngikut mode gelap/terang */
    <NotificationProvider>
      <div className="flex min-h-dvh">
        <BlockedWatcher />
        <Sidebar role={userRole} fullName={profile?.full_name ?? "Admin"} avatarUrl={profile?.avatar_url ?? null} permissions={permissions} />
        <MobileNav role={userRole} fullName={profile?.full_name ?? "Admin"} avatarUrl={profile?.avatar_url ?? null} permissions={permissions} />

        <main className="flex-1 min-w-0 overflow-x-clip overflow-y-auto max-w-full pt-[calc(56px+env(safe-area-inset-top,0px))] lg:pt-0" style={{ backgroundColor: "var(--bg-muted, #F0F0F0)" }}>
          <div className="flex items-center justify-between px-4 sm:px-6 lg:px-8 py-2 mb-2">
            <div />
            <RealtimeClock />
          </div>
          <div className="mx-auto w-full max-w-[1280px] px-4 pb-[calc(88px+env(safe-area-inset-bottom,0px))] sm:px-6 lg:px-8 lg:pb-8">
            {children}
          </div>
        </main>
      </div>
    </NotificationProvider>
  );
}
