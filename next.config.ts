import type { NextConfig } from "next";

// Every page shows signed-in data, so nothing is cached between users.
// Cache Components is off on purpose (see DECISIONS.md).
const nextConfig: NextConfig = {};

export default nextConfig;
