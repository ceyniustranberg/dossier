import path from "node:path";
import type { NextConfig } from "next";

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  // A stray package-lock.json in the home directory makes Turbopack infer the workspace
  // root as ~/, which drags unrelated files into module resolution. Pin it to this project.
  turbopack: { root: path.join(__dirname) },
  // PGlite (local development and tests only) ships its own wasm and must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
  // Agents read a dossier at /d/<id>.md (the brief) or /d/<id>.json (the open file format).
  async rewrites() {
    return [
      { source: "/d/:id.md", destination: "/api/dossiers/:id/brief" },
      { source: "/d/:id.json", destination: "/api/dossiers/:id/brief?format=json" },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // A board's URL is its only secret: never send it to the sites its links point at.
      { source: "/d/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },
};

export default nextConfig;
