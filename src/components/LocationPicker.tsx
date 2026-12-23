"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  MapPin,
  Navigation as LocateFixed,
  Spinner as Loader2,
} from "@coolicons/react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
// leaflet.css dimuat di MapPickerInner (lazy) agar tidak masuk First Load.
import styles from "@/styles/components/shared/LocationPicker.module.css";

type Location = {
  latitude: number;
  longitude: number;
  radius_meters: number;
};

type LocationPickerProps = {
  value: Location;
  onChange: (location: Location) => void;
};

const MapPicker = dynamic(() => import("./MapPickerInner").then((m) => m.MapPickerInner), {
  ssr: false,
  loading: () => (
    <div className={styles.mapLoadingBox}>
      <Loader2 className="h-6 w-6 animate-spin" />
      <span>Memuat peta...</span>
    </div>
  ),
});

export function LocationPicker({ value, onChange }: LocationPickerProps) {
  const [geoError, setGeoError] = useState<string | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);

  const autoLocateUser = async () => {
    if (!navigator.geolocation) {
      setGeoError("Geolocation tidak didukung browser ini.");
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude, accuracy: acc } = position.coords;
        setAccuracy(Math.round(acc));
        setLocating(false);
        onChange({ ...value, latitude, longitude });
      },
      (error) => {
        setLocating(false);
        const msg =
          error.code === 1
            ? "Izin lokasi ditolak. Harap izinkan akses lokasi."
            : error.code === 2
              ? "Tidak dapat menemukan lokasi. Pastikan GPS aktif."
              : "Gagal mendapatkan lokasi. Coba lagi.";
        setGeoError(msg);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.coordInputs}>
        <div className={styles.coordField}>
          <label className={styles.coordLabel}>Latitude</label>
          <input
            type="number"
            step="any"
            value={value.latitude}
            onChange={(e) =>
              onChange({ ...value, latitude: parseFloat(e.target.value) || 0 })
            }
            className={styles.coordInput}
            placeholder="-6.2088"
          />
        </div>
        <div className={styles.coordField}>
          <label className={styles.coordLabel}>Longitude</label>
          <input
            type="number"
            step="any"
            value={value.longitude}
            onChange={(e) =>
              onChange({ ...value, longitude: parseFloat(e.target.value) || 0 })
            }
            className={styles.coordInput}
            placeholder="106.8456"
          />
        </div>
        <button
          type="button"
          onClick={autoLocateUser}
          className={styles.locateButton}
          title="Pakai lokasi saya sekarang sebagai titik PKL"
        >
          <LocateFixed className="w-4 h-4" />
          {locating ? "Mencari GPS…" : "Pakai Lokasi Saya"}
        </button>
      </div>

      <MapPicker value={value} onChange={onChange} />

      <div className={styles.coordInfo}>
        <div className={styles.coordText}>
          <MapPin className="w-3 h-3" />
          <span>
            Lat: {value.latitude.toFixed(6)}, Lng: {value.longitude.toFixed(6)}
            {accuracy !== null && (
              <> — akurasi GPS saat diambil ±{accuracy} m{accuracy > 50 ? " (kurang pas, coba di area terbuka)" : ""}</>
            )}
          </span>
        </div>
      </div>

      <div className={styles.radiusSection}>
        <label className={styles.radiusLabel}>
          Radius: <strong>{value.radius_meters}m</strong>
        </label>
        <input
          type="range"
          min={10}
          max={2000}
          step={10}
          value={value.radius_meters}
          onChange={(e) =>
            onChange({ ...value, radius_meters: parseInt(e.target.value, 10) })
          }
          className={styles.radiusSlider}
        />
        <label className={styles.radiusLabel} htmlFor="radius-meters-input">
          Atau ketik radius (meter):
        </label>
        <input
          id="radius-meters-input"
          type="number"
          min={10}
          max={10000}
          step={5}
          value={value.radius_meters}
          onChange={(e) =>
            onChange({ ...value, radius_meters: parseFloat(e.target.value) || 10 })
          }
          className={styles.coordInput}
          style={{ maxWidth: 160, minHeight: 44 }}
        />
        <div className={styles.radiusTicks}>
          <span>10m</span>
          <span>500m</span>
          <span>1km</span>
          <span>2km</span>
        </div>
      </div>

      <ConfirmDialog
        open={!!geoError}
        onClose={() => setGeoError(null)}
        onConfirm={() => setGeoError(null)}
        title="Error Lokasi"
        message={geoError || ""}
        confirmLabel="OK"
        variant="warning"
      />
    </div>
  );
}
