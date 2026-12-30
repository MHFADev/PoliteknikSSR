import { ImageResponse } from "next/og";

export const runtime = "edge";

// Ikon PWA 512x512 digenerate supaya manifest memenuhi syarat
// install Chrome tanpa file biner tambahan di repo.
export function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#2563eb",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ fontSize: 190, fontWeight: 800, letterSpacing: -4 }}>SSR</div>
        <div style={{ fontSize: 64, fontWeight: 700 }}>PKL</div>
      </div>
    ),
    { width: 512, height: 512 }
  );
}
