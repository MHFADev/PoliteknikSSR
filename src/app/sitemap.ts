import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://pkl.politeknikssr.web.id";
  return ["/login", "/register", "/syarat"].map((path) => ({
    url: base + path,
    changeFrequency: "monthly" as const,
    priority: path === "/login" ? 1 : 0.8,
  }));
}
