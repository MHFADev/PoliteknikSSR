/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=()" },
      { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self' 'unsafe-inline' https://accounts.google.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://github.com https://raw.githubusercontent.com https://avatars.githubusercontent.com https://*.tile.openstreetmap.org https://*.basemaps.cartocdn.com https://server.arcgisonline.com https://lh3.googleusercontent.com; connect-src 'self' https://accounts.google.com https://nominatim.openstreetmap.org https://photon.komoot.io; frame-src https://accounts.google.com https://www.google.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" },
    ]}];
  },
  swcMinify: true,
  compress: true,
  allowedDevOrigins: ["http://10.100.6.77"],
  images: {
    // Foto aplikasi disajikan same-origin (/api/files) atau host S3;
    // tambahkan hostname S3_PUBLIC_BASE_URL di sini bila dipakai.
    remotePatterns: [],
    formats: ["image/avif", "image/webp"],
  },
  experimental: {
    // Halaman dinamis tidak disajikan dari cache router client:
    // sesudah sesi dicabut, klik menu harus refetch ke server,
    // bukan menampilkan halaman lama lalu diam/blank di sana.
    staleTimes: { dynamic: 0, static: 180 },
    // Lampiran screenshot laporan maks 5 MB lewat server action.
    serverActions: { bodySizeLimit: "6mb" },
    // Per-icon/per-modul: barrel import tidak menarik seluruh paket.
    // (lucide-react dihapus: tidak ada di dependencies.)
    optimizePackageImports: [
      "@coolicons/react",
      
      "framer-motion",
    ],
  },
};

export default nextConfig;
