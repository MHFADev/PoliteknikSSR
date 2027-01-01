"use client";
import { BookOpen, Printer, QrCode, MapPin, FileText, Notebook, CalendarDays, CircleUser, CircleCheck, Users, Award, Megaphone } from "@coolicons/react";
import { RoleBadge } from "@/components/ui/RoleBadge";
import { StatusBadge } from "@/components/ui/StatusBadge";
import styles from "@/styles/components/panduan/ManualBook.module.css";
import type { AppIcon } from "@/components/ui/Icon";

type Section = { icon: AppIcon; title: string; steps: string[]; note?: string };

const SISWA: Section[] = [
  { icon: CircleUser, title: "1. Hari pertama: login, pilih pembimbing, foto", steps: ["Daftar akun, lalu tunggu disetujui admin. Sesudah disetujui, buka pkl.politeknikssr.web.id dan masuk dengan Google atau email + kata sandi.", "PENTING, lakukan ini dulu sebelum absen: buka menu Lainnya → Profil Saya, lalu pilih Pembimbing PKL kamu (tombol Ganti/Pilih) dan simpan. Absensi belum bisa dilakukan sebelum pembimbing dipilih.", "Masih di Profil Saya: periksa nama, NIS, jurusan, kelas, asal sekolah, lalu upload foto profil (geser + zoom saat upload).", "Sesudah pembimbing terpasang dan foto terisi, barulah lanjut ke menu Absensi."], note: "Lupa kata sandi? Pakai tautan Lupa kata sandi di halaman login." },
  { icon: MapPin, title: "2. Presensi GPS otomatis (tanpa scan)", steps: ["Pastikan pembimbing sudah dipilih di Profil Saya. Belum dipilih? Absensi tidak akan bisa dicatat, pilih dulu.", "Datang ke titik lokasi PKL yang diatur admin, nyalakan GPS HP.", "Buka web dan login — di dashboard atau menu Absensi, izinkan akses lokasi saat diminta browser.", "Kalau posisi di dalam radius titik PKL dan masih jam aktif, presensi tercatat otomatis, tidak perlu scan QR. Kartu status menampilkan Sudah absen + jamnya.", "Status Masuk bila sebelum batas terlambat, Terlambat bila lewat. Di luar radius presensi tidak terhitung dan jarakmu dari titik ditampilkan.", "Cadangan: scan QR dari pembimbing/admin di menu Absensi bila GPS bermasalah."], note: "GPS ditolak browser? Aktifkan izin lokasi untuk situs ini di pengaturan browser, lalu Coba Lagi." },
  { icon: FileText, title: "3. Pengajuan izin & sakit", steps: ["Menu Pengajuan Izin, pilih jenis Izin / Sakit / Cuti.", "Isi tanggal mulai–selesai dan alasan yang jelas.", "Lampirkan bukti bila ada (surat dokter untuk sakit).", "Kirim, lalu pantau statusnya: Menunggu, Disetujui, atau Ditolak. Yang disetujui otomatis mewarnai kalender."], note: "Ajukan sebelum hari H bila bisa, jangan sesudah alfa tercatat." },
  { icon: Notebook, title: "4. Logbook kegiatan harian", steps: ["Menu Kegiatan Harian, tambah kegiatan tiap hari PKL.", "Tulis judul, uraian pekerjaan, dan lampirkan foto kegiatan bila diminta.", "Simpan. Pembimbing menilai dan memberi catatan dari menu Penilaian Kegiatan."] },
  { icon: CalendarDays, title: "5. Kalender & pengumuman", steps: ["Menu Kalender: tiap tanggal berwarna + bericon sesuai status presensi, ketuk tanggal untuk agenda.", "Menu Pengumuman: baca info dari admin/pembimbing, yang terbaru di atas."] },
  { icon: MapPin, title: "6. Kalau presensi gagal", steps: ["Cek dulu pembimbing sudah dipilih di menu Profil Saya. Belum ada pembimbing = absensi belum bisa dicatat.", "Cek GPS aktif dan kamu benar-benar di titik lokasi (jarak tampil di layar absensi).", "Cek jam: scan hanya dibuka pada jadwal masuk hari aktif.", "Masih gagal? Screenshot error-nya, pakai tombol Lapor di web atau hubungi pembimbing hari itu juga."] },
];

const PEMBIMBING: Section[] = [
  { icon: CircleUser, title: "1. Login & profil", steps: ["Masuk dengan Google atau email + kata sandi di pkl.politeknikssr.web.id.", "Menu Profil Saya: lengkapi nama, NIP/NIK, jurusan, dan foto profil."] },
  { icon: QrCode, title: "2. Generate QR presensi", steps: ["Menu Generate QR, buat QR sesi presensi untuk siswa bimbinganmu.", "Tampilkan QR di layar/proyektor saat jam masuk; siswa scan dari menu Absensi QR atau kamera HP.", "QR berlaku sesuai durasi yang diatur admin di Lokasi GPS; buat ulang bila kedaluwarsa."], note: "Presensi siswa tetap dicek GPS di server, QR saja tidak cukup dari luar lokasi." },
  { icon: FileText, title: "3. Review izin & sakit", steps: ["Menu Persetujuan Izin: pengajuan siswa bimbinganmu yang menunggu tampil di sini.", "Baca alasan + bukti lampiran, lalu Setujui atau Tolak dengan catatan bila perlu.", "Yang disetujui otomatis masuk kalender siswa sebagai Izin/Sakit/Cuti."] },
  { icon: Notebook, title: "4. Nilai logbook kegiatan", steps: ["Menu Penilaian Kegiatan: buka logbook siswa per tanggal.", "Beri nilai dan catatan pembinaan, simpan. Siswa melihat hasilnya di Kegiatan Harian."] },
  { icon: Users, title: "5. Siswa bimbingan & kalender", steps: ["Dashboard menampilkan ringkasan siswa bimbingan dan status presensi hari ini bericon + label.", "Menu Kalender Bimbingan: foto siswa bimbinganmu yang hadir muncul di tiap tanggal; ketuk tanggal untuk nama, kelas, jurusan, asal sekolah, status, dan jam hadirnya."] },
  { icon: Award, title: "6. Sertifikat, nilai & laporan", steps: ["Menu Sertifikat & Nilai: isi nilai akhir dan periode PKL siswa, lalu hasilkan sertifikat/rekap.", "Periksa nama, NIS, jurusan, dan periode sebelum dibagikan ke siswa."] },
  { icon: Megaphone, title: "7. Kendala siswa", steps: ["Siswa gagal presensi: cek GPS/radius dan jadwal dulu, screenshot error membantu admin.", "Akun siswa belum bisa masuk: kemungkinan menunggu persetujuan admin atau data profil belum lengkap."] },
];

export function ManualBook({ role }: { role: "siswa" | "pembimbing" }) {
  const sections = role === "siswa" ? SISWA : PEMBIMBING;
  return (
    <div className={styles.wrapper}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}><BookOpen className="h-6 w-6" aria-hidden="true" /> Manual Book {role === "siswa" ? "Siswa" : "Pembimbing"}</h1>
          <p className={styles.subtitle}>Panduan memakai Web PKL Politeknik SSR, langkah demi langkah.</p>
          <RoleBadge role={role} size="md" />
        </div>
        <button type="button" className={styles.printBtn} onClick={() => window.print()}>
          <Printer className="h-5 w-5" aria-hidden="true" /> Cetak / Simpan PDF
        </button>
      </header>

      <section className={styles.legendCard} aria-label="Keterangan icon status presensi">
        <h2 className={styles.legendTitle}>Keterangan status presensi</h2>
        <div className={styles.legendRow}>
          {["hadir", "telat", "izin", "sakit", "cuti", "alfa", "libur", "event"].map((s) => (
            <StatusBadge key={s} status={s} />
          ))}
        </div>
        <p className={styles.legendNote}>Status dibedakan icon + label, bukan warna saja. Icon yang sama dipakai di kalender, legenda, agenda, dan badge.</p>
        <div className={styles.legendRow}>
          {["siswa", "pembimbing", "admin", "owner", "root"].map((r) => (
            <RoleBadge key={r} role={r} />
          ))}
        </div>
      </section>

      <nav className={styles.toc} aria-label="Daftar isi">
        {sections.map((s, i) => (
          <a key={s.title} href={`#panduan-${i}`} className={styles.tocLink}>{s.title}</a>
        ))}
      </nav>

      {sections.map((s, i) => {
        const Icon = s.icon;
        return (
          <section key={s.title} id={`panduan-${i}`} className={styles.card}>
            <h2 className={styles.cardTitle}><Icon className="h-5 w-5" aria-hidden="true" /> {s.title}</h2>
            <ol className={styles.steps}>
              {s.steps.map((step) => (
                <li key={step}><CircleCheck className={styles.stepIcon} aria-hidden="true" /><span>{step}</span></li>
              ))}
            </ol>
            {s.note && <p className={styles.note}>{s.note}</p>}
          </section>
        );
      })}
      <footer className={styles.footer}>Politeknik SSR — Manajemen PKL · pkl.politeknikssr.web.id</footer>
    </div>
  );
}
