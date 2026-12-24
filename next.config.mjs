/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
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
    // Lampiran screenshot laporan maks 5 MB lewat server action.
    serverActions: { bodySizeLimit: "6mb" },
    // Per-icon/per-modul: barrel import tidak menarik seluruh paket.
    // (lucide-react dihapus: tidak ada di dependencies.)
    optimizePackageImports: [
      "@coolicons/react",
      
      "date-fns",
      "framer-motion",
    ],
  },
};

export default nextConfig;
