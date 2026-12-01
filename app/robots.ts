import type { MetadataRoute } from "next";

// Mise is a private, signed-in tool with business data. Nothing should be indexed.
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
