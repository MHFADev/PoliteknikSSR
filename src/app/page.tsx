import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createDbClient } from "@/lib/db/table";
import { getSessionUser } from "@/lib/auth/session";
import { dashboardPathForRole } from "@/lib/auth/guard-rules";

export default async function RootPage() {
  const user = await getSessionUser();
  if (!user) {
    // Tamu bersih (tanpa cookie sesi) langsung ke login polos.
    // Cookie basi harus dibersihkan dulu agar tidak loop dashboard<->login.
    const jar = cookies();
    const hasStale = jar.has("pkl_session") || jar.has("pkl_claims");
    redirect(hasStale ? "/api/auth/session-ended" : "/login");
  }

  const db = createDbClient();
  const { data: profile } = await db
    .from("profiles")
    .select("role, approved, profile_completed")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || !profile.profile_completed) redirect("/complete-profile");
  if (!profile.approved) redirect("/waiting-approval");
  redirect(dashboardPathForRole(profile.role));
}
