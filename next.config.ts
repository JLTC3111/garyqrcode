import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: process.cwd(),
  },
  // Other websites must not show the staff sign-in inside their own pages.
  async headers() {
    return [{ source: "/staff", headers: [{ key: "X-Frame-Options", value: "DENY" }] }];
  },
};

export default nextConfig;
