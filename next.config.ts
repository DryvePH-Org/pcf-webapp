import type { NextConfig } from "next";

// Headers sent on every response. The Content-Security-Policy is built per
// request in src/proxy.ts because it carries a one-time nonce.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  // Camera supports receipt uploads, and microphone supports budget dictation.
  {
    key: "Permissions-Policy",
    value:
      "camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
];

const nextConfig: NextConfig = {
  // Lets a second dev server (for example one pointed at a local database)
  // run beside the main one: NEXT_DIST_DIR=.next-alt pnpm dev -p 3200
  distDir: process.env.NEXT_DIST_DIR || ".next",
  output: "standalone",
  outputFileTracingIncludes: {
    "/*": ["./docs/GROKBOT_BUYING_ROUTINE.md", "./docs/GROKBOT_DRYVE_ROUTINE.md", "./docs/GROKBOT_OPERATIONS_ROUTINE.md",
      "./docs/GROKBOT_DOCS_ROUTINE.md", "./docs/GROKBOT_ADMIN_BANK_ROUTINE.md", "./docs/GROKBOT_SELLING_ROUTINE.md"],
  },
  poweredByHeader: false,
  // the practice copy (scripts/practice.mjs) is shown to people: no developer button over the page
  ...(process.env.PRACTICE ? { devIndicators: false as const } : {}),
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  experimental: {
    serverActions: { bodySizeLimit: "1mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
