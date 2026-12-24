// PgAuthProvider — IAuthProvider di atas auth sendiri (Neon).
// Identitas+password di users (kanonis bersama), profil PKL di
// profiles, sesi cookie httpOnly app='pkl' (lib/auth/session).
// Penulisan users+profiles transaksional via lib/auth/accounts.
import type { IAuthProvider, AuthUser } from "../interfaces/IAuthProvider";
import { createDbClient } from "@/lib/db/table";
import {
  createSession, destroySession, getSessionUser,
  verifyCredentials, hashPassword,
} from "@/lib/auth/session";
import {
  createAccount, getAccountById, updateAccount, deleteAccount,
} from "@/lib/auth/accounts";

function toAuthUser(p: any): AuthUser {
  return {
    id: p.id,
    email: p.email,
    role: p.role,
    user_metadata: { ...(p.metadata ?? {}), full_name: p.full_name, approved: p.approved },
  };
}

export class PgAuthProvider implements IAuthProvider {
  async signIn(email: string, password: string) {
    const { profile, error } = await verifyCredentials(email, password);
    if (error || !profile) return { user: null, error };
    if (profile.metadata?.blocked === true) return { user: null, error: "AKUN_DIBLOKIR" };
    await createSession(profile.id);
    return { user: toAuthUser(profile) };
  }

  async signUp(input: { email: string; password: string; metadata?: Record<string, any> }) {
    try {
      const account = await createAccount({
        email: input.email,
        passwordHash: await hashPassword(input.password),
        profile: {
          full_name: input.metadata?.full_name || "Pengguna Baru",
          role: ["siswa", "pembimbing"].includes(input.metadata?.role)
            ? input.metadata!.role : "siswa",
          approved: false,
          profile_completed: true,
          metadata: {},
        },
      });
      return { userId: account.id };
    } catch (err: any) {
      return { error: err?.code === "23505" ? "Email sudah terdaftar." : err?.message };
    }
  }

  async signOut(): Promise<void> { await destroySession(); }

  async getCurrentUser(): Promise<AuthUser | null> {
    const user = await getSessionUser();
    if (!user) return null;
    return this.getUserById(user.id);
  }

  async getUserById(userId: string): Promise<AuthUser | null> {
    const account = await getAccountById(userId);
    return account ? toAuthUser(account) : null;
  }

  async updateUser(userId: string, data: { metadata?: Record<string, any>; password?: string }) {
    const profilePatch: Record<string, any> = {};
    if (data.metadata) {
      const db = createDbClient();
      const { data: existing } = await db.from("profiles")
        .select("metadata").eq("id", userId).maybeSingle();
      if (!existing) return { error: "User tidak ditemukan." };
      const { full_name, role, approved, kelas, ...rest } = data.metadata;
      if (full_name !== undefined) profilePatch.full_name = full_name;
      if (role !== undefined) profilePatch.role = role;
      if (approved !== undefined) profilePatch.approved = approved;
      if (kelas !== undefined) profilePatch.kelas = kelas;
      profilePatch.metadata = { ...(existing.metadata ?? {}), ...rest };
    }
    if (!data.password && Object.keys(profilePatch).length === 0) return {};
    try {
      // Password (users) + patch profil dalam satu transaksi.
      await updateAccount(userId, {
        passwordHash: data.password ? await hashPassword(data.password) : undefined,
        profilePatch,
      });
      return {};
    } catch (err: any) {
      return { error: err?.message };
    }
  }

  async deleteUser(userId: string) {
    try {
      await deleteAccount(userId);
      return {};
    } catch (err: any) {
      return { error: err?.message };
    }
  }

  async listUsers() {
    const db = createDbClient();
    const { data } = await db.from("profiles")
      .select("id, full_name, role, kelas, approved, metadata, created_at, users(email)")
      .order("created_at", { ascending: false });
    return (data || []).map((r: any) => ({
      id: r.id, email: r.users?.email ?? "",
      metadata: { ...(r.metadata ?? {}), full_name: r.full_name, role: r.role, kelas: r.kelas, approved: r.approved },
      createdAt: r.created_at,
    }));
  }

  async getUserMetadata(userId: string) {
    const user = await this.getUserById(userId);
    return user?.user_metadata ?? null;
  }
}
