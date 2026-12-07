/* 站点形态: 纯客户端单页应用, 由 nuxt generate 产出静态站点;
 * 资源用相对路径引用(cdnURL "./"), 部署到任意子路径都不需要改配置 */
import { defineNuxtConfig } from "nuxt/config";

export default defineNuxtConfig({
  compatibilityDate: "2025-11-01",
  ssr: false,
  /* 页面切换由 lib/store.ts 自己的页面状态驱动, 不需要文件路由 */
  pages: false,
  devtools: { enabled: false },
  telemetry: false,
  css: ["~/assets/css/globals.css"],
  app: {
    baseURL: "/",
    /* 产物里的脚本与样式一律写成相对路径, 站点放在哪一层都能直接用 */
    cdnURL: "./",
    head: {
      htmlAttrs: { lang: "zh-CN" },
      title: "泣水音乐",
      meta: [
        {
          name: "description",
          content: "泣水音乐的网页版在线播放器, 在线曲库, 播放队列与歌词都在浏览器里完成"
        },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { name: "theme-color", content: "#f0f0f0" },
        { name: "author", content: "JularDepick" }
      ],
      link: [{ rel: "icon", href: "favicon.png" }]
    }
  },
  typescript: { strict: true, typeCheck: false },
  nitro: {
    /* 静态产物直接落在 dist, 与 CI 约定的构建目录一致 */
    output: { publicDir: "dist" }
  }
});
