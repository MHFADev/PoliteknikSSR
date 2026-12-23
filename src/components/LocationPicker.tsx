"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  MapPin,
  Navigation as LocateFixed,
  Spinner as Loader2,
  Search,
} from "@coolicons/react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { MapFocus } from "./MapPickerInner";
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
  /** Nama tempat hasil pencarian, untuk mengisi field Nama Lokasi. */
  onPlaceName?: (name: string) => void;
};

type SearchResult = {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  name?: string;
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

const NOMINATIM = "https://nominatim.openstreetmap.org";

function shortName(result: SearchResult): string {
  if (result.name && result.name.trim()) return result.name.trim();
  return result.display_name.split(",")[0]?.trim() || result.display_name;
}

export function LocationPicker({ value, onChange, onPlaceName }: LocationPickerProps) {
  const [geoError, setGeoError] = useState<string | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchMsg, setSearchMsg] = useState<string | null>(null);
  const [detected, setDetected] = useState<string | null>(null);
  const searchAbort = useRef<AbortController | null>(null);
  const reverseAbort = useRef<AbortController | null>(null);
  const skipReverse = useRef(true);
  const skipSearch = useRef(false);

  const flyTo = (latitude: number, longitude: number, zoom = 17) =>
    setFocus({ latitude, longitude, zoom, key: Date.now() });

  // Cari lokasi: debounce 650ms (hormati rate limit Nominatim ~1 req/detik),
  // minimal 3 huruf, hasil dibatalkan bila ketikan berubah.
  useEffect(() => {
    if (skipSearch.current) { skipSearch.current = false; return; }
    const q = query.trim();
    if (q.length < 3) {
      setResults([]);
      setSearching(false);
      setSearchMsg(null);
      return;
    }
    const timer = setTimeout(async () => {
      searchAbort.current?.abort();
      const ctrl = new AbortController();
      searchAbort.current = ctrl;
      setSearching(true);
      setSearchMsg(null);
      try {
        const url =
          `${NOMINATIM}/search?format=jsonv2&limit=6&addressdetails=1` +
          `&accept-language=id&q=${encodeURIComponent(q)}`;
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as SearchResult[];
        setResults(data);
        if (data.length === 0) {
          setSearchMsg("Tidak ketemu. Coba nama tempat + kota, mis. “Politeknik SSR Bogor”.");
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setResults([]);
          setSearchMsg("Pencarian gagal (jaringan). Geser pin di peta saja, tetap bisa.");
        }
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    }, 650);
    return () => clearTimeout(timer);
  }, [query]);

  // Reverse geocode ringan sesudah pin digeser/diklik (debounce, 1 request).
  useEffect(() => {
    if (skipReverse.current) {
      skipReverse.current = false;
      return;
    }
    const timer = setTimeout(async () => {
      reverseAbort.current?.abort();
      const ctrl = new AbortController();
      reverseAbort.current = ctrl;
      try {
        const url =
          `${NOMINATIM}/reverse?format=jsonv2&zoom=18&accept-language=id` +
          `&lat=${value.latitude}&lon=${value.longitude}`;
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) return;
        const data = (await res.json()) as { display_name?: string; name?: string };
        const label = data.name?.trim() || data.display_name?.split(",").slice(0, 2).join(",").trim();
        if (label) setDetected(label);
      } catch {
        /* diam saja: nama terdeteksi hanya bantuan, bukan jalur utama */
      }
    }, 900);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.latitude, value.longitude]);

  const pickResult = (result: SearchResult) => {
    const latitude = parseFloat(result.lat);
    const longitude = parseFloat(result.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    skipReverse.current = true;
    setAccuracy(null);
    setDetected(result.display_name);
    onChange({ ...value, latitude, longitude });
    onPlaceName?.(shortName(result));
    flyTo(latitude, longitude, 17);
    setResults([]);
    skipSearch.current = true;
    setQuery(shortName(result));
  };

  const autoLocateUser = () => {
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
        flyTo(latitude, longitude, 17);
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
      <div className={styles.searchBlock}>
        <label className={styles.coordLabel} htmlFor="location-search">
          Cari lokasi
        </label>
        <div className={styles.searchRow}>
          <div className={styles.searchBox}>
            <Search className="h-4 w-4" aria-hidden />
            <input
              id="location-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={styles.searchInput}
              placeholder="Ketik nama tempat / alamat, mis. Politeknik SSR Bogor"
              autoComplete="off"
            />
            {searching && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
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
        {results.length > 0 && (
          <ul className={styles.resultList} role="listbox" aria-label="Hasil pencarian lokasi">
            {results.map((r) => (
              <li key={r.place_id}>
                <button type="button" className={styles.resultItem} onClick={() => pickResult(r)}>
                  <MapPin className="h-4 w-4 shrink-0" aria-hidden />
                  <span>{r.display_name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {searchMsg && (
          <p className={styles.searchMsg} role="status">
            {searchMsg}
          </p>
        )}
        <p className={styles.mapHint}>
          Klik hasil pencarian, lalu <strong>geser pin</strong> atau <strong>klik titik di peta</strong>{" "}
          untuk menyesuaikan persisnya. Lingkaran teal adalah radius absen.
        </p>
      </div>

      <MapPicker value={value} onChange={onChange} focus={focus} accuracy={accuracy} />

      <div className={styles.coordInfo}>
        <div className={styles.coordText}>
          <MapPin className="w-3 h-3" />
          <span>
            {detected ? <>{detected} — </> : null}
            {value.latitude.toFixed(6)}, {value.longitude.toFixed(6)}
            {accuracy !== null && (
              <>
                {" "}
                — akurasi GPS ±{accuracy} m
                {accuracy > 50 ? " (kurang pas, coba di area terbuka)" : ""}
              </>
            )}
          </span>
        </div>
        {detected && onPlaceName && (
          <button
            type="button"
            className={styles.useNameButton}
            onClick={() => onPlaceName(detected.split(",")[0].trim())}
          >
            Pakai nama ini
          </button>
        )}
      </div>

      <div className={styles.radiusSection}>
        <label className={styles.radiusLabel}>
          Radius absen: <strong>{value.radius_meters}m</strong>
        </label>
        <input
          type="range"
          min={10}
          max={2000}
          step={10}
          value={Math.min(value.radius_meters, 2000)}
          onChange={(e) =>
            onChange({ ...value, radius_meters: parseInt(e.target.value, 10) })
          }
          className={styles.radiusSlider}
          aria-label="Radius absen dalam meter"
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

      <details className={styles.manualDetails}>
        <summary>Atur koordinat manual (latitude/longitude)</summary>
        <div className={styles.coordInputs}>
          <div className={styles.coordField}>
            <label className={styles.coordLabel} htmlFor="manual-lat">
              Latitude
            </label>
            <input
              id="manual-lat"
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
            <label className={styles.coordLabel} htmlFor="manual-lng">
              Longitude
            </label>
            <input
              id="manual-lng"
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
            className={styles.useNameButton}
            onClick={() => flyTo(value.latitude, value.longitude, 17)}
          >
            Lihat di peta
          </button>
        </div>
      </details>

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
