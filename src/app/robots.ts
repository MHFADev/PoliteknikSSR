import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/login", "/register", "/syarat"], disallow: ["/dashboard/", "/api/"] },
    sitemap: "https://pkl.politeknikssr.web.id/sitemap.xml",
  };
}
