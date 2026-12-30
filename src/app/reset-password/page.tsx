"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { resetPasswordWithToken } from "./actions";
import { PasswordVisibilityToggle } from "@/components/ui/PasswordEye";

function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) { setError("Konfirmasi password tidak sama."); return; }
    setBusy(true);
    const result = await resetPasswordWithToken(token, password);
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    router.replace("/login");
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <form onSubmit={onSubmit} className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-8">
        <h1 className="text-lg font-bold text-gray-900 mb-2">Atur Ulang Password</h1>
        <p className="text-sm text-gray-500 mb-6">
          {token ? "Masukkan password baru untuk akun Anda." : "Link reset tidak valid. Minta link baru dari halaman login."}
        </p>
        <label className="block text-sm font-medium mb-1" htmlFor="pw">Password baru</label>
        <div className="relative mb-4">
          <input id="pw" type={showPassword ? "text" : "password"} required minLength={8} value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full border rounded-xl px-3 py-2.5 pr-[52px]" autoComplete="new-password" />
          <PasswordVisibilityToggle show={showPassword} label="password baru" onToggle={() => setShowPassword((v) => !v)} />
        </div>
        <label className="block text-sm font-medium mb-1" htmlFor="pw2">Ulangi password</label>
        <div className="relative mb-4">
          <input id="pw2" type={showConfirm ? "text" : "password"} required minLength={8} value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="w-full border rounded-xl px-3 py-2.5 pr-[52px]" autoComplete="new-password" />
          <PasswordVisibilityToggle show={showConfirm} label="ulangi password" onToggle={() => setShowConfirm((v) => !v)} />
        </div>
        {error && <p role="alert" className="text-sm text-red-600 mb-4">{error}</p>}
        <button disabled={busy || !token} className="w-full py-2.5 rounded-xl bg-gray-900 text-white text-sm font-semibold disabled:opacity-50">
          {busy ? "Menyimpan…" : "Simpan Password Baru"}
        </button>
      </form>
    </main>
  );
}

export default function ResetPasswordPage() {
  return <Suspense><ResetForm /></Suspense>;
}
