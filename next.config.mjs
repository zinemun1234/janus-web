import { dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const isVercel = Boolean(process.env.VERCEL);
const apiPort = process.env.JANUS_API_PORT || "8787";

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: __dirname,
  ...(!isVercel
    ? {
        async rewrites() {
          return [
            {
              source: "/api/generate",
              destination: `http://127.0.0.1:${apiPort}/api/generate`,
            },
          ];
        },
      }
    : {}),
};

export default nextConfig;
