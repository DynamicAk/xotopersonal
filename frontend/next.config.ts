import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  redirects: async () =>
    [
      // Use the Firebase-authorized hostname for the local production preview.
      ...(process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_API_URL === "http://localhost:8000" ? [{
        source: "/:path*",
        has: [{ type: "host" as const, value: "127\\.0\\.0\\.1" }],
        destination: "http://localhost:3123/:path*",
      }] : []),
      // Old two-door addresses.
      { source: "/therapy", destination: "/" },
      { source: "/therapy/find", destination: "/people" },
      { source: "/therapy/login", destination: "/start?mode=signin" },
    ].map((r) => ({ ...r, permanent: false })),
};

export default nextConfig;
