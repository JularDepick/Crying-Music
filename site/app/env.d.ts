/* 样式与静态资源在构建期由 Vite 处理, 类型检查只需要一个宽松声明 */
declare module "*.module.css" {
  const classes: Record<string, string>;
  export default classes;
}

declare module "*.css" {
  const content: string;
  export default content;
}
