"use server"

import { createClient } from "@/lib/supabase/server"
import { requireCaller, getSessionUser, getMentorId } from "@/lib/auth/guard"

export async function checkTutorialNeeded(): Promise<boolean> {
  try {
    // Milik pemanggil sendiri; allowUnapproved karena tutorial awal
    // memang untuk akun yang baru masuk.
    const caller = await requireCaller(undefined, { allowUnapproved: true })
    if (!caller) return false
    const authUser = await getSessionUser()
    if (!authUser || authUser.id !== caller.id) return false
    const settings = authUser.user_metadata?.settings || {}
    if (settings.tutorialCompleted) return false

    if (caller.role === "siswa") {
      if (!(await getMentorId(caller.id))) return false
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
  const authUser = await getSessionUser()
  if (!authUser || authUser.id !== caller.id) return
  const currentSettings = authUser.user_metadata?.settings || {}
  // Hanya flag tutorial milik sendiri yang ditulis.
  await supabase.auth.updateUser({
    data: {
      settings: { ...currentSettings, tutorialCompleted: true },
    },
  })
}
