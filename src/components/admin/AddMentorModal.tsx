"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Spinner as Loader2, Plus } from "@coolicons/react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { addMentor } from "@/actions/admin";
import { getStudyPrograms } from "@/actions/broadcast";
import { PasswordVisibilityToggle } from "@/components/ui/PasswordEye";

export function AddMentorModal() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [programs, setPrograms] = useState<{ id: string; nama: string; schoolName?: string | null }[]>([]);
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState({ fullName: "", email: "", password: "", identityNumber: "", jurusanId: "", schoolName: "" });

  useEffect(() => {
    if (open) getStudyPrograms().then((d) => setPrograms(d as any));
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const r = await addMentor(form);
    setBusy(false);
    if (!r.success) { setError(r.message); return; }
    toast(`Akun pembimbing ${form.fullName} dibuat dan langsung aktif.`);
    setOpen(false);
    setForm({ fullName: "", email: "", password: "", identityNumber: "", jurusanId: "", schoolName: "" });
    router.refresh();
  }

  const field = (label: string, node: React.ReactNode) => (
    <div>
      <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{label}</label>
      {node}
    </div>
  );
  const inputCls = "w-full rounded-lg border border-outline px-3 py-2.5 text-sm bg-card";

  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" /> Tambah Pembimbing
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Tambah Akun Pembimbing">
        <form onSubmit={submit} className="space-y-4">
          {field("Nama Lengkap", <input required className={inputCls} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Nama pembimbing" />)}
          {field("Email", <input required type="email" className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="nama@sekolah.ac.id" />)}
          {field("Password (min. 8 karakter)",
            <div style={{ position: "relative" }}>
              <input required minLength={8} type={showPassword ? "text" : "password"} className={inputCls} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Min. 8 karakter" />
              <PasswordVisibilityToggle show={showPassword} onToggle={() => setShowPassword(!showPassword)} label="password pembimbing" />
            </div>)}
          {field("NIP / NIDN (opsional)", <input className={inputCls} value={form.identityNumber} onChange={(e) => setForm({ ...form, identityNumber: e.target.value })} />)}
          {field("Jurusan", (
            <select className={inputCls} value={form.jurusanId} onChange={(e) => setForm({ ...form, jurusanId: e.target.value })}>
              <option value="">Pilih jurusan</option>
              {programs.map((p) => <option key={p.id} value={p.id}>{p.nama}{p.schoolName ? ` — ${p.schoolName}` : ""}</option>)}
            </select>))}
          {field("Asal Sekolah (opsional)", <input className={inputCls} value={form.schoolName} onChange={(e) => setForm({ ...form, schoolName: e.target.value })} placeholder="Contoh: SMK Persada Husada Indonesia" />)}
          {error && <p className="text-sm" style={{ color: "#dc2626" }}>{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Batal</Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Buat Akun Pembimbing
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
