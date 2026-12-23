"use client";

/**
 * GoogleSignInButton — login Google tanpa domain supabase.co.
 *
 * Jalur utama (gratis): Google Identity Services (GIS) tombol resmi Google
 * dirender di domain sendiri, ID token diserahkan ke Supabase lewat
 * signInWithIdToken. Layar pilih akun Google tampil atas nama domain
 * aplikasi, bukan <ref>.supabase.co. Nonce pola resmi Supabase: hash
 * SHA-256 hex ke Google, nilai raw ke signInWithIdToken.
 *
 * Syarat aktif: env NEXT_PUBLIC_GOOGLE_CLIENT_ID terisi Client ID yang sama
 * dengan Google provider di Supabase Auth, dan origin aplikasi terdaftar di
 * Authorized JavaScript origins OAuth client Google. Bila env kosong atau
 * script GIS gagal dimuat, fallback ke OAuth redirect lama (signInWithGoogle)
 * supaya login tidak pernah rusak.
 *
 * Setelah sesi terbentuk, alur existing yang menentukan tujuan: root page
 * mengarahkan user Google yang datanya belum lengkap ke /complete-profile,
 * layout dashboard menahan akun belum approved di /waiting-approval, trigger
 * database membuat profil approved=false role siswa. Komponen ini tidak
 * menyentuh role/approved sama sekali.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Spinner as Loader2 } from "@coolicons/react";
import { createClient } from "@/lib/supabase/client";
import { signInWithGoogle } from "@/actions/auth";

type CredentialResponse = { credential?: string };

type GoogleAccountsId = {
  initialize: (config: Record<string, unknown>) => void;
  renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
};

declare global {
  interface Window {
    google?: { accounts: { id: GoogleAccountsId } };
  }
}

const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";
let gisScriptPromise: Promise<void> | null = null;

function loadGisScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gisScriptPromise) return gisScriptPromise;
  gisScriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error("gis-script-failed"));
    };
    document.head.appendChild(script);
  });
  return gisScriptPromise;
}

async function createNoncePair(): Promise<{ rawNonce: string; hashedNonce: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const rawNonce = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(rawNonce),
  );
  const hashedNonce = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return { rawNonce, hashedNonce };
}

function friendlyError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("nonce")) {
    return "Sesi login Google kedaluwarsa. Coba ketuk tombol Google sekali lagi.";
  }
  if (m.includes("audience") || m.includes("client id") || m.includes("unacceptable")) {
    return "Konfigurasi login Google belum cocok. Hubungi admin, atau masuk dengan email dan kata sandi.";
  }
  return "Login Google gagal. Coba lagi, atau masuk dengan email dan kata sandi.";
}

const FALLBACK_BUTTON_STYLE: React.CSSProperties = {
  width: "100%",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "10px",
  minHeight: "52px",
  padding: "12px 16px",
  borderRadius: "14px",
  border: "1px solid var(--color-outline)",
  background: "var(--bg-card)",
  fontSize: "0.875rem",
  fontWeight: 600,
  color: "var(--color-ink)",
  cursor: "pointer",
  transition: "all 0.15s",
};

export function GoogleSignInButton({
  onError,
  redirectTo = "/",
}: {
  onError: (message: string | null) => void;
  redirectTo?: string;
}) {
  const router = useRouter();
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const containerRef = useRef<HTMLDivElement>(null);
  const rawNonceRef = useRef<string>("");
  const [mode, setMode] = useState<"gis" | "fallback">(clientId ? "gis" : "fallback");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const handleCredential = useCallback(
    async (response: CredentialResponse) => {
      if (!response.credential) {
        onError("Login Google dibatalkan. Coba lagi bila ingin masuk dengan Google.");
        setAttempt((a) => a + 1);
        return;
      }
      setBusy(true);
      onError(null);
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithIdToken({
        provider: "google",
        token: response.credential,
        nonce: rawNonceRef.current,
      });
      if (error) {
        setBusy(false);
        onError(friendlyError(error.message));
        // Nonce sekali pakai: siapkan pasangan baru untuk percobaan berikut.
        setAttempt((a) => a + 1);
        return;
      }
      // Root page + layout dashboard yang menentukan complete-profile /
      // waiting-approval / dashboard sesuai profil & approved.
      router.replace(redirectTo);
      router.refresh();
    },
    [onError, router, redirectTo],
  );

  useEffect(() => {
    if (!clientId || mode !== "gis") return;
    let cancelled = false;

    (async () => {
      try {
        await loadGisScript();
        const { rawNonce, hashedNonce } = await createNoncePair();
        if (cancelled || !containerRef.current || !window.google) return;
        rawNonceRef.current = rawNonce;
        window.google.accounts.id.initialize({
          client_id: clientId,
          nonce: hashedNonce,
          callback: handleCredential,
          auto_select: false,
          cancel_on_tap_outside: true,
        });
        const width = Math.min(
          400,
          Math.max(240, Math.floor(containerRef.current.clientWidth) || 320),
        );
        containerRef.current.innerHTML = "";
        window.google.accounts.id.renderButton(containerRef.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: "continue_with",
          shape: "rectangular",
          logo_alignment: "left",
          locale: "id",
          width,
        });
      } catch {
        if (!cancelled) {
          setMode("fallback");
          onError(
            "Tombol Google cepat gagal dimuat. Pakai tombol di bawah ini, atau masuk dengan email dan kata sandi.",
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [clientId, mode, attempt, handleCredential, onError]);

  async function handleFallback() {
    setBusy(true);
    onError(null);
    const result = await signInWithGoogle(undefined, redirectTo);
    if (result.error) {
      onError(result.error);
      setBusy(false);
      return;
    }
    if (result.url) {
      window.location.href = result.url;
    }
  }

  if (mode === "fallback") {
    return (
      <button type="button" onClick={handleFallback} disabled={busy} style={FALLBACK_BUTTON_STYLE}>
        {busy ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
        )}
        {busy ? "Memproses..." : "Lanjutkan dengan Google"}
      </button>
    );
  }

  return (
    <div style={{ position: "relative", minHeight: "44px" }}>
      <div
        ref={containerRef}
        aria-label="Lanjutkan dengan Google"
        style={{
          display: "flex",
          justifyContent: "center",
          opacity: busy ? 0.55 : 1,
          pointerEvents: busy ? "none" : "auto",
        }}
      />
      {busy && (
        <div
          role="status"
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            fontSize: "0.875rem",
            fontWeight: 600,
            color: "var(--color-ink)",
          }}
        >
          <Loader2 className="h-5 w-5 animate-spin" /> Memproses...
        </div>
      )}
    </div>
  );
}
