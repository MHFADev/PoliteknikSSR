"use server"

import { cache } from "react"
import { createClient, createAdminClient } from "@/lib/supabase/server"
import { isRegisterRole } from "@/lib/auth/guard-rules"
import { getSessionUser } from "@/lib/auth/guard"

// Dedupe per request: halaman complete-profile + isProfileComplete
// dalam render yang sama cukup satu getUser + satu query profiles.
const loadCurrentProfile = cache(async () => {
  const user = await getSessionUser()
  if (!user) return null

  const supabase = createClient()
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, role, identity_number, jurusan_id, instansi, kelas, approved")
    .eq("id", user.id)
    .single()

  return profile
})

export async function getCurrentProfile() {
  return loadCurrentProfile()
}

/**
 * Melengkapi profil SEKALI saja, untuk user baru yang belum approved
 * (mis. baru masuk via Google, profil lahir siswa/belum-approved dari
 * trigger). Begitu profil sudah lengkap atau sudah disetujui admin,
 * peran dan data inti terkunci: perubahan hanya lewat admin. Tanpa
 * kunci ini, siswa yang sudah approved bisa mengganti dirinya jadi
 * pembimbing kapan saja.
 */
export async function completeProfile(data: {
  fullName: string
  role: string
  jurusanId?: string
  identityNumber?: string
  instansi?: string
  kelas?: string
}) {
  const user = await getSessionUser()
  if (!user) return { error: "Sesi tidak ditemukan. Silakan login ulang." }

  if (!isRegisterRole(data.role)) {
    return { error: "Peran tidak valid. Hanya siswa atau pembimbing." }
  }
  if (!data.fullName?.trim()) {
    return { error: "Nama lengkap wajib diisi." }
  }
  if (!data.identityNumber?.trim()) {
    return { error: "Nomor Induk (NISN/NIP) wajib diisi." }
  }

  const adminSupabase = createAdminClient()

  const { data: existing } = await adminSupabase
    .from("profiles")
    .select("full_name, identity_number, role, approved")
    .eq("id", user.id)
    .maybeSingle()

  if (existing?.approved === true) {
    return {
      error:
        "Akun kamu sudah disetujui admin, jadi peran dan data inti tidak bisa diubah lewat halaman ini. Hubungi admin bila ada data yang perlu diperbaiki.",
    }
  }

  const alreadyComplete = !!(
    existing?.full_name &&
    existing.full_name !== "Pengguna Baru" &&
    existing.identity_number
  )
  if (alreadyComplete) {
    return {
      error:
        "Profil kamu sudah lengkap dan sedang menunggu persetujuan admin, jadi peran dan data inti tidak bisa diubah lagi lewat halaman ini. Hubungi admin bila ada data yang salah.",
    }
  }

  // approved tidak pernah dinaikkan di sini: tetap false sampai admin
  // menyetujui. Update difilter approved=false supaya persetujuan admin
  // yang masuk di tengah proses tidak tertimpa balik jadi belum approved.
  const profileData = {
    full_name: data.fullName.trim(),
    role: data.role,
    identity_number: data.identityNumber.trim(),
    jurusan_id: data.jurusanId || null,
    instansi: data.instansi || null,
    kelas: data.kelas || null,
  }
  const { data: updated, error } = existing
    ? await adminSupabase
        .from("profiles")
        .update(profileData)
        .eq("id", user.id)
        .eq("approved", false)
        .select("id")
    : await adminSupabase
        .from("profiles")
        .insert({ id: user.id, approved: false, ...profileData })
        .select("id")

  if (error) return { error: error.message }
  if (!updated || updated.length === 0) {
    return {
      error:
        "Akun kamu sudah disetujui admin, jadi peran dan data inti tidak bisa diubah lewat halaman ini. Hubungi admin bila ada data yang perlu diperbaiki.",
    }
  }

  // Metadata hanya cermin tampilan; otorisasi membaca profiles.
  // Aman ditulis di sini karena user yang sudah approved sudah ditolak
  // di atas, jadi role metadata tidak akan menimpa role sesudah approved.
  await adminSupabase.auth.admin.updateUserById(user.id, {
    user_metadata: {
      ...user.user_metadata,
      role: data.role,
      full_name: data.fullName.trim(),
      profile_completed: true,
    },
  })

  return { success: true }
}

export async function isProfileComplete() {
  const profile = await getCurrentProfile()
  if (!profile) return false
  return !!(
    profile.full_name &&
    profile.full_name !== "Pengguna Baru" &&
    profile.identity_number
  )
}
