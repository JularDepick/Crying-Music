/* 用户服务配置: 接口基址候选, 路径, 协议版本与网页端客户端识别码单点集中 */

export const apiConfig = {
  baseUrls: ["https://crying-music.uxiyu.xyz", "http://uxiyu.xyz:26714"],
  path: "api/",
  protocolVersion: 2,
  clientSecret: "cc5ecd1226202ed6fe743c12d4da80bf3396c5be13bd7dcf8485fee7cc837dcf1bd6fbe5ce8ecba7dfe9f9f0df20d44d1a58d7d6153ede2ebc19973854b56d2d"
} as const;

export function userApiUrls(path: string): string[] {
  const sub = apiConfig.path.replace(/^\/+/, "");
  return apiConfig.baseUrls.map((one) => one.replace(/\/+$/, "") + "/" + sub + path);
}
