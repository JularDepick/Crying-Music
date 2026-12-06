import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* 发布形态是纯静态产物: 构建输出到被 git 忽略的 dist */
  output: "export",
  distDir: "dist",
  trailingSlash: true,
  images: { unoptimized: true },
  /* web 客户端密钥在构建期读 .env 并明文注入前端产物, 暂不做混淆 */
  env: { WEB_CLIENT_SECRET: process.env.WEB_CLIENT_SECRET ?? "" }
};

export default nextConfig;
