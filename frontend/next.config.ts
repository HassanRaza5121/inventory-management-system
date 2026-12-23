import type { NextConfig } from "next";

const reviewApi = process.env.INVENTORY_REVIEW_API_ORIGIN;
const reviewHost = "review.localhost";

const config: NextConfig = {
  ...(reviewApi ? { allowedDevOrigins: [reviewHost] } : {}),
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
  async rewrites() {
    const origin = new URL(
      process.env.INVENTORY_API_ORIGIN ?? "http://127.0.0.1:3001",
    ).origin;
    const routes = [
      {
        source: "/api/reminders",
        destination: `${origin}/api/reminders`,
      },
      {
        source: "/api/audit/:path*",
        destination: `${origin}/api/audit/:path*`,
      },
      {
        source: "/api/reports/:path*",
        destination: `${origin}/api/reports/:path*`,
      },
      {
        source: "/api/counts/:path*",
        destination: `${origin}/api/counts/:path*`,
      },
      {
        source: "/api/labels/:path*",
        destination: `${origin}/api/labels/:path*`,
      },
      {
        source: "/api/licenses/:path*",
        destination: `${origin}/api/licenses/:path*`,
      },
      {
        source: "/api/pilot/:path*",
        destination: `${origin}/api/pilot/:path*`,
      },
      {
        source: "/api/maintenance/:path*",
        destination: `${origin}/api/maintenance/:path*`,
      },
      {
        source: "/api/clearance/:path*",
        destination: `${origin}/api/clearance/:path*`,
      },
      {
        source: "/api/purchasing/:path*",
        destination: `${origin}/api/purchasing/:path*`,
      },
      { source: "/api/auth/:path*", destination: `${origin}/api/auth/:path*` },
      {
        source: "/api/stock/:path*",
        destination: `${origin}/api/stock/:path*`,
      },
      {
        source: "/api/assets/:path*",
        destination: `${origin}/api/assets/:path*`,
      },
      {
        source: "/api/catalog/:path*",
        destination: `${origin}/api/catalog/:path*`,
      },
      {
        source: "/api/directory/:path*",
        destination: `${origin}/api/directory/:path*`,
      },
      {
        source: "/api/admin/accounts/:path*",
        destination: `${origin}/api/admin/accounts/:path*`,
      },
    ];
    if (!reviewApi) return routes;
    const reviewOrigin = new URL(reviewApi).origin;
    return {
      beforeFiles: [],
      afterFiles: [
        ...routes.map(({ source, destination }) => ({
          source,
          destination: reviewOrigin + destination.slice(origin.length),
          has: [{ type: "host" as const, value: "review\\.localhost" }],
        })),
        ...routes,
      ],
      fallback: [],
    };
  },
};

export default config;
