"use client";


import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  Spinner as Loader2,
  Plus,
  MapPin,
  Trash as Trash2,
  Pencil as Edit,
} from "@coolicons/react";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  getLocations,
  addLocation,
  updateLocation,
  deleteLocation,
} from "@/actions/location";
import { LocationPicker } from "@/components/LocationPicker";
import { ScheduleCard } from "@/components/attendance/ScheduleCard";
import { toast } from "@/components/ui/Toast";
import styles from "@/styles/pages/dashboard/admin/Lokasi.module.css";

type Location = {
  id: string;
  nama: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
};

export default function AdminLokasiPage() {
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Location | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [namaLokasi, setNamaLokasi] = useState("");
  const [tempLocation, setTempLocation] = useState({
    latitude: -6.2088,
    longitude: 106.8456,
    radius_meters: 100,
  });

  async function loadLocations() {
    setLoading(true);
    const data = await getLocations();
    setLocations(data);
    setLoading(false);
  }

  useEffect(() => {
    loadLocations();
  }, []);

  function openAdd() {
    setEditing(null);
    setError(null);
    const defaultLoc = locations[0] ?? {
      latitude: -6.2088,
      longitude: 106.8456,
      radius_meters: 50,
    };
    setNamaLokasi("");
    setTempLocation({
      latitude: defaultLoc.latitude,
      longitude: defaultLoc.longitude,
      radius_meters: 50,
    });
    setModalOpen(true);
  }

  function openEdit(loc: Location) {
    setEditing(loc);
    setError(null);
    setNamaLokasi(loc.nama);
    setTempLocation({
      latitude: loc.latitude,
      longitude: loc.longitude,
      radius_meters: loc.radiusMeters,
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    const form = new FormData(e.currentTarget);
    const nama = form.get("nama") as string;
    const radius_meters = tempLocation.radius_meters;

    if (isNaN(radius_meters) || radius_meters < 1) {
      setError("Radius harus lebih dari 0.");
      setIsSubmitting(false);
      return;
    }

    let result;
    if (editing) {
      result = await updateLocation(
        editing.id,
        nama,
        tempLocation.latitude,
        tempLocation.longitude,
        radius_meters,
      );
    } else {
      result = await addLocation(
        nama,
        tempLocation.latitude,
        tempLocation.longitude,
        radius_meters,
      );
    }

    setIsSubmitting(false);

    if (!result.success) {
      setError(result.message ?? "Gagal menyimpan.");
      return;
    }

    setModalOpen(false);
    setEditing(null);
    toast(editing ? "Titik lokasi diperbarui." : "Titik lokasi ditambahkan. Presensi GPS aktif.");
    loadLocations();
  }

  async function handleDelete(id: string) {
    setConfirmDeleteId(id);
  }

  const confirmDeleteAction = async () => {
    if (!confirmDeleteId) return;
    const res = await deleteLocation(confirmDeleteId);
    toast(res.success ? "Titik lokasi dihapus." : (res.message ?? "Gagal menghapus lokasi."), res.success ? "success" : "error");
    setConfirmDeleteId(null);
    loadLocations();
  };

  return (
    <div className={styles.pageContainer}>
      <div className={styles.pageHeader}>
        <h1>Lokasi GPS</h1>
        <p>
          Atur titik GPS dan jadwal presensi. Siswa hanya terhitung absen
          bila scan QR di dalam radius titik ini, pada hari dan jam aktif.
          Tanpa titik lokasi, presensi ditolak server.
        </p>
      </div>

      <Card>
        <CardHeader
          title="Daftar Lokasi"
          subtitle="Siswa harus berada dalam radius salah satu titik ini saat scan QR"
          action={
            <Button onClick={openAdd}>
              <Plus className="h-4 w-4" />
              Tambah Lokasi
            </Button>
          }
        />

        {loading ? (
          <div className={styles.loadingSpinner}>
            <Loader2 className="h-6 w-6 animate-spin text-steel" />
          </div>
        ) : locations.length === 0 ? (
          <p className={styles.emptyState}>
            Belum ada titik lokasi — presensi siswa saat ini DITOLAK server.
            Tambahkan titik di lokasi PKL untuk mengaktifkan absensi.
          </p>
        ) : (
          <div className={styles.locationList}>
            {locations.map((loc) => (
              <div key={loc.id} className={styles.locationItem}>
                <div className={styles.locationInfo}>
                  <div className={styles.locationIcon}>
                    <MapPin className="h-4 w-4" />
                  </div>
                  <div>
                    <p className={styles.locationName}>{loc.nama}</p>
                    <p className={styles.locationCoords}>
                      {loc.latitude.toFixed(6)}, {loc.longitude.toFixed(6)}{" "}
                      &mdash; Radius {loc.radiusMeters}m
                    </p>
                  </div>
                </div>
                <div className={styles.locationActions}>
                  <Button variant="ghost" aria-label="Edit lokasi" onClick={() => openEdit(loc)}>
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" aria-label="Hapus lokasi" onClick={() => handleDelete(loc.id)}>
                    <Trash2 className="h-4 w-4 text-danger" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <ScheduleCard />

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
          setError(null);
        }}
        title={editing ? "Edit Lokasi" : "Tambah Lokasi"}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Nama Lokasi</label>
            <input
              name="nama"
              type="text"
              required
              value={namaLokasi}
              onChange={(e) => setNamaLokasi(e.target.value)}
              placeholder="Gedung Utama Kampus"
              className={styles.formInput}
            />
          </div>



          <LocationPicker
            value={tempLocation}
            onChange={(newLoc) => setTempLocation(newLoc)}
            onPlaceName={(name) => setNamaLokasi(name)}
          />


          {error && <p className={styles.formError}>{error}</p>}

          <div className={styles.formActions}>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setModalOpen(false);
                setEditing(null);
                setError(null);
              }}
            >
              Batal
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? "Simpan" : "Tambah"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!confirmDeleteId}
        onClose={() => setConfirmDeleteId(null)}
        onConfirm={confirmDeleteAction}
        title="Hapus Lokasi"
        message="Hapus lokasi ini?"
        confirmLabel="Hapus"
        variant="danger"
      />
    </div>
  );
}
