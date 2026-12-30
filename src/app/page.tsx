import { redirect } from "next/navigation";
import { createDbClient } from "@/lib/db/table";
import { getSessionUser } from "@/lib/auth/session";
import { dashboardPathForRole } from "@/lib/auth/guard-rules";

export default async function RootPage() {
  const user = await getSessionUser();
  if (!user) redirect("/api/auth/session-ended");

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
