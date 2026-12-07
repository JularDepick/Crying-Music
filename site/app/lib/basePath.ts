/* 站点可能被部署在任意子路径下, 页面里的静态资源一律用相对路径引用,
 * 因此这里把传入的站点内路径去掉开头的斜杠, 让浏览器按当前文档位置解析 */
export function withBasePath(path: string): string {
  return path.replace(/^\/+/, "");
}
