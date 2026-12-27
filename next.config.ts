import path from "node:path";
import type { NextConfig } from "next";

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
];

const nextConfig: NextConfig = {
  // A stray package-lock.json in the home directory makes Turbopack infer the workspace
  // root as ~/, which drags unrelated files into module resolution. Pin it to this project.
  turbopack: { root: path.join(__dirname) },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // Don't tell the sites a card links to which board the click came from.
      { source: "/d/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
};

export default nextConfig;
