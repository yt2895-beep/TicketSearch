import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  /** 避免与上级目录 lockfile 冲突时 Turbopack 误判根目录，导致找不到本项目的 node_modules */
  turbopack: {
    root: projectRoot,
  },
};

export default nextConfig;
