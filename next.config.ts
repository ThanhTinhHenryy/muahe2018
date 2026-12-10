import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL)
  : null;
const canOptimizeSupabaseImages = supabaseUrl?.protocol === "https:";

const nextConfig: NextConfig = {
  images: {
    unoptimized: !canOptimizeSupabaseImages,
    minimumCacheTTL: 60,
    remotePatterns: canOptimizeSupabaseImages && supabaseUrl
      ? [{
          protocol: "https",
          hostname: supabaseUrl.hostname,
          ...(supabaseUrl.port ? { port: supabaseUrl.port } : {}),
          pathname: `${supabaseUrl.pathname.replace(/\/$/, "")}/storage/v1/object/public/**`,
          search: "",
        }]
      : [],
  },
  cacheComponents: true,
  partialPrefetching: true,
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
