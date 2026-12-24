"use server";

import { consumePasswordResetToken } from "@/lib/auth/session";

export async function resetPasswordWithToken(token: string, newPassword: string) {
  return consumePasswordResetToken(token, newPassword);
}
