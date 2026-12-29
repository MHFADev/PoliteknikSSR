"use server"

import { cache } from "react"
import { createDbClient } from "@/lib/db/table";
import { isRegisterRole } from "@/lib/auth/guard-rules"
import { getSessionUser } from "@/lib/auth/guard"

// Dedupe per request: halaman complete-profile + isProfileComplete
// dalam render yang sama cukup satu getUser + satu query profiles.
const loadCurrentProfile = cache(async () => {
  const user = await getSessionUser()
  if (!user) return null

  const db = createDbClient()
  let res = await db.from("profiles").select("full_name, role, identity_number, jurusan_id, instansi, school_name, kelas, approved, profile_completed").eq("id", user.id).single()
  if (res.error) res = await db.from("profiles").select("full_name, role, identity_number, jurusan_id, instansi, kelas, approved, profile_completed").eq("id", user.id).single()
  const profile = res.data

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
  schoolName?: string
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

  const db = createDbClient()

  const { data: existing } = await db
    .from("profiles")
    .select("full_name, identity_number, role, approved, profile_completed")
    .eq("id", user.id)
    .maybeSingle()

  if (existing?.approved === true) {
    return {
      error:
        "Akun kamu sudah disetujui admin, jadi peran dan data inti tidak bisa diubah lewat halaman ini. Hubungi admin bila ada data yang perlu diperbaiki.",
    }
  }

  const alreadyComplete = existing?.profile_completed === true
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
    ...(data.instansi !== undefined ? { instansi: data.instansi || null } : {}),
    school_name: data.schoolName || null,
    kelas: data.kelas || null,
    profile_completed: true,
  }
  let { data: updated, error } = existing
    ? await db
        .from("profiles")
        .update(profileData)
        .eq("id", user.id)
        .eq("approved", false)
        .select("id")
    : await db
        .from("profiles")
        .insert({ id: user.id, approved: false, ...profileData })
        .select("id")

  if (error && /school_name/.test(error.message)) {
    const { school_name, ...rest } = profileData as any;
    const retry = existing
      ? await db.from("profiles").update(rest).eq("id", user.id).eq("approved", false).select("id")
      : await db.from("profiles").insert({ id: user.id, approved: false, ...rest }).select("id");
    updated = retry.data; error = retry.error;
  }
  if (error) return { error: error.message }
  if (!updated || updated.length === 0) {
    return {
      error:
        "Akun kamu sudah disetujui admin, jadi peran dan data inti tidak bisa diubah lewat halaman ini. Hubungi admin bila ada data yang perlu diperbaiki.",
    }
  }

  const { refreshClaimsCookie } = await import("@/lib/auth/session");
  await refreshClaimsCookie(user.id);

  return { success: true }
}

export async function isProfileComplete() {
  const profile = await getCurrentProfile()
  if (!profile) return false
  return profile.profile_completed === true
}
