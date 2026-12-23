"use client";

/*
 * ScheduleCard — jadwal presensi global (admin/owner/root).
 * Jam masuk, batas terlambat, jam pulang/batas scan, hari aktif,
 * durasi QR, ambang akurasi GPS. Disimpan via saveAttendanceSchedule
 * yang ter-guard ADMIN_ROLES di server.
 */
import { useEffect, useState } from "react";
import { Clock, Spinner as Loader2 } from "@coolicons/react";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import {
  getAttendanceSettings,
  saveAttendanceSchedule,
} from "@/actions/attendance";

const DAYS = [
  { value: 1, label: "Senin" },
  { value: 2, label: "Selasa" },
  { value: 3, label: "Rabu" },
  { value: 4, label: "Kamis" },
  { value: 5, label: "Jumat" },
  { value: 6, label: "Sabtu" },
  { value: 0, label: "Minggu" },
];

const inputStyle: React.CSSProperties = {
  width: "100%",
  minHeight: 44,
  padding: "0.5rem 0.75rem",
  border: "1px solid var(--color-outline, #CBD5E1)",
  borderRadius: 10,
  fontSize: "1rem",
  background: "var(--bg-card, #fff)",
  color: "inherit",
};
const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: "0.8rem",
  fontWeight: 600,
  marginBottom: "0.3rem",
};
const hintStyle: React.CSSProperties = {
  fontSize: "0.75rem",
  color: "#64748B",
  marginTop: "0.25rem",
  lineHeight: 1.45,
};

export function ScheduleCard() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entryTime, setEntryTime] = useState("07:00");
  const [lateTime, setLateTime] = useState("08:10");
  const [checkoutTime, setCheckoutTime] = useState("17:00");
  const [workDays, setWorkDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [qrDuration, setQrDuration] = useState(12);
  const [maxGpsAccuracyM, setMaxGpsAccuracyM] = useState(100);

  useEffect(() => {
    getAttendanceSettings()
      .then((s) => {
        setEntryTime(s.entryTime);
        setLateTime(s.lateTime);
        setCheckoutTime(s.checkoutTime);
        setWorkDays(s.workDays);
        setQrDuration(s.qrDuration);
        setMaxGpsAccuracyM(s.maxGpsAccuracyM);
      })
      .finally(() => setLoading(false));
  }, []);

  function toggleDay(day: number) {
    setWorkDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (workDays.length === 0) {
      setError("Pilih minimal satu hari aktif PKL.");
      return;
    }
    setSaving(true);
    const result = await saveAttendanceSchedule({
      entryTime,
      lateTime,
      checkoutTime,
      workDays,
      qrDuration,
      maxGpsAccuracyM,
    });
    setSaving(false);
    if (result.error) {
      setError(result.error);
      toast(result.error, "error");
      return;
    }
    toast(
      result.warning ??
        "Jadwal presensi tersimpan. Berlaku untuk scan berikutnya."
    );
    if (result.warning) setError(result.warning);
  }

  return (
    <Card>
      <CardHeader
        title="Jadwal Masuk PKL"
        subtitle="Jam masuk, batas terlambat, batas scan, dan hari aktif (WIB, jam server)"
      />
      {loading ? (
        <div style={{ padding: "1rem", display: "flex", gap: "0.5rem", alignItems: "center" }}>
          <Loader2 className="h-5 w-5 animate-spin" /> Memuat jadwal…
        </div>
      ) : (
        <form
          onSubmit={handleSave}
          style={{ padding: "0 1.25rem 1.25rem", display: "flex", flexDirection: "column", gap: "1rem" }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: "1rem",
            }}
          >
            <div>
              <label style={labelStyle} htmlFor="sched-entry">Jam masuk</label>
              <input id="sched-entry" type="time" required value={entryTime}
                onChange={(e) => setEntryTime(e.target.value)} style={inputStyle} />
              <p style={hintStyle}>Scan dibuka 2 jam sebelum jam ini.</p>
            </div>
            <div>
              <label style={labelStyle} htmlFor="sched-late">Batas terlambat</label>
              <input id="sched-late" type="time" required value={lateTime}
                onChange={(e) => setLateTime(e.target.value)} style={inputStyle} />
              <p style={hintStyle}>Scan mulai jam ini tercatat Terlambat.</p>
            </div>
            <div>
              <label style={labelStyle} htmlFor="sched-checkout">Jam pulang / batas scan</label>
              <input id="sched-checkout" type="time" required value={checkoutTime}
                onChange={(e) => setCheckoutTime(e.target.value)} style={inputStyle} />
              <p style={hintStyle}>Sesudah jam ini presensi masuk ditutup.</p>
            </div>
            <div>
              <label style={labelStyle} htmlFor="sched-qr">Durasi QR (jam)</label>
              <input id="sched-qr" type="number" min={1} max={72} required value={qrDuration}
                onChange={(e) => setQrDuration(parseInt(e.target.value) || 12)} style={inputStyle} />
              <p style={hintStyle}>Umur token QR harian sejak digenerate.</p>
            </div>
            <div>
              <label style={labelStyle} htmlFor="sched-acc">Ambang akurasi GPS (m)</label>
              <input id="sched-acc" type="number" min={10} max={1000} step={10} required
                value={maxGpsAccuracyM}
                onChange={(e) => setMaxGpsAccuracyM(parseInt(e.target.value) || 100)}
                style={inputStyle} />
              <p style={hintStyle}>
                Akurasi lebih buruk dari ±nilai ini diminta ulang, tidak
                langsung ditolak permanen. Umumnya 100 m.
              </p>
            </div>
          </div>

          <fieldset style={{ border: "none", padding: 0, margin: 0 }}>
            <legend style={labelStyle}>Hari aktif PKL</legend>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
              {DAYS.map((d) => {
                const active = workDays.includes(d.value);
                return (
                  <button
                    key={d.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleDay(d.value)}
                    style={{
                      minHeight: 44,
                      padding: "0.5rem 0.9rem",
                      borderRadius: 10,
                      border: `1px solid ${active ? "#2563EB" : "#CBD5E1"}`,
                      background: active ? "#2563EB" : "#fff",
                      color: active ? "#fff" : "#334155",
                      fontWeight: 600,
                      fontSize: "0.85rem",
                      cursor: "pointer",
                    }}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {error && (
            <p role="alert" style={{ color: "#B91C1C", fontSize: "0.85rem", margin: 0 }}>
              {error}
            </p>
          )}
          <div>
            <Button type="submit" disabled={saving} style={{ minHeight: 44 }}>
              <Clock className="h-4 w-4" />
              {saving ? "Menyimpan…" : "Simpan Jadwal"}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
