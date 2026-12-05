import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Permite builds de prueba en otra carpeta sin pisar la de `pnpm dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Hay otro pnpm-lock.yaml en el home: fijamos la raíz del proyecto.
  outputFileTracingRoot: import.meta.dirname,
  turbopack: { root: import.meta.dirname },
};

export default nextConfig;
