"use server"

import { createClient, createAdminClient } from "@/lib/supabase/server"
import { requireCaller } from "@/lib/auth/guard"

export async function checkTutorialNeeded(): Promise<boolean> {
  try {
    // Milik pemanggil sendiri; allowUnapproved karena tutorial awal
    // memang untuk akun yang baru masuk.
    const caller = await requireCaller(undefined, { allowUnapproved: true })
    if (!caller) return false
    const supabase = createClient()
    const { data: { user: authUser } } = await supabase.auth.getUser()
    if (!authUser || authUser.id !== caller.id) return false
    const settings = authUser.user_metadata?.settings || {}
    if (settings.tutorialCompleted) return false

    if (caller.role === "siswa") {
      const { data: mentor } = await createAdminClient()
        .from("student_mentors")
        .select("mentor_id")
        .eq("student_id", caller.id)
        .maybeSingle()
      if (!mentor) return false
    }

    return true
  } catch (err) {
    console.error("[tutorial] checkTutorialNeeded error:", err)
    return false
  }
}

export async function completeTutorial(): Promise<void> {
  const caller = await requireCaller(undefined, { allowUnapproved: true })
  if (!caller) return
  const supabase = createClient()
  const { data: { user: authUser } } = await supabase.auth.getUser()
  if (!authUser || authUser.id !== caller.id) return
  const currentSettings = authUser.user_metadata?.settings || {}
  // Hanya flag tutorial milik sendiri yang ditulis.
  await supabase.auth.updateUser({
    data: {
      settings: { ...currentSettings, tutorialCompleted: true },
    },
  })
}
