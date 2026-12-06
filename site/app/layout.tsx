import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "泣水音乐",
  description: "泣水音乐的网页版在线播放器, 在线曲库, 播放队列与歌词都在浏览器里完成",
  authors: [{ name: "JularDepick", url: "https://github.com/JularDepick" }],
  icons: { icon: "/favicon.png" }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f0f0f0"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}