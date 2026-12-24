import type { NextConfig } from "next";

const { NEON_AUTH_BASE_URL, NEON_AUTH_COOKIE_SECRET, NEON_DATA_API_URL } = process.env;

const nextConfig: NextConfig = {
  // Built into the browser code, so it says only whether accounts exist.
  env: { ACCOUNTS_ENABLED: NEON_AUTH_BASE_URL && NEON_AUTH_COOKIE_SECRET && NEON_DATA_API_URL ? "on" : "" },
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
      {
        source: "/tesseract/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800" }],
      },
    ];
  },
};

export default nextConfig;
