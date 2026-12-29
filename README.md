<div align="center">

# Crying-Music

[![Version](https://img.shields.io/badge/Version-0.1.0-red)](./version.index.md)
[![Copyright](https://img.shields.io/badge/Copyright-JularDepick-0066AA)](./COPYRIGHT)
[![License](https://img.shields.io/badge/License-AGPL--3.0-orange)](./LICENSE)

[简体中文]
| [English](./README_en-US.md)

</div>

---

一个参考主流音乐播放器实现的桌面音乐播放器, 界面由 Qt Quick / QML 绘制, 同一仓库内另有 [网页客户端](./site/README.md), 由 Nuxt 静态生成


## 功能特性

### Quick App

- 音乐库: 手动添加或扫描本地文件夹, 读取标签里的歌名, 歌手, 专辑, 内嵌封面与内嵌歌词, 按列表展示
- 喜欢与最近: 单曲喜欢标记与最近播放列表, 随存储目录落盘
- 播放: 播放暂停, 上下曲, 进度拖动, 音量与静音, 播放顺序切换, 播放列表与断点续播
- 在线曲库: 首页推荐以封面网格展示, 支持流式播放与下载, 封面与歌词落在本地缓存, 播放过的曲目整曲缓存到本地并在下载时复用
- 搜索: 顶栏关键字搜索, 精确与模糊两路匹配, 结果页可直接播放
- 歌词页: 全屏歌词, 逐行高亮, 增强歌词的逐字进度, 在线歌词边下边显, 右键菜单可调字号, 颜色, 显示位置与偏移
- 桌面悬浮歌词: 独立悬浮窗, 可调行数(单行或双行预告), 字体, 字号, 颜色与底色不透明度, 位置记忆并在显示器变化后夹回屏内, 可锁定鼠标穿透, 播放栏, 系统托盘与设置页三处开关, 右键悬浮窗直达设置页的桌面歌词分类
- 系统托盘: 菜单含正在播放, 播放暂停, 上一曲, 下一曲, 播放顺序, 静音, 喜欢, 显示或隐藏桌面歌词, 锁定桌面歌词, 打开歌词页, 设置, 主题, 关于与许可, 显示或隐藏主窗口与退出
- 设置与主题: 设置页分五组分类(播放与下载, 歌词与缓存, 桌面歌词, 按键绑定, 关于与许可), 在线播放策略, 下载命名与目录, 封面与音频缓存的上限与清理, 歌词增强开关, 界面, 歌词页与悬浮歌词三处字体分别切换, 过渡动画与 GPU 硬件加速两个开关, 六个播放控制动作的快捷键可自定义, 六套预设配色(四套亮色与两套深色)
- 用户: 邮箱验证码登录, 无需注册, 登录状态在本地保留 7 天, QQ 号邮箱自动缓存并展示 QQ 头像, 累计听歌时长换算用户等级并定时上报, 未登录不影响任何听歌功能
- 快捷键: 空格播放暂停, Ctrl+空格停止, Ctrl+Alt+, 切上一曲, Ctrl+Alt+. 切下一曲, Ctrl+上下调音量

### Web

- 在线曲库: 与桌面端共用在线清单, 首页推荐封面网格与顶栏搜索, 封面与歌词缓存在浏览器
- 播放: 播放栏与播放列表面板, 全局快捷键
- 歌词与主题: 全屏歌词页含逐行高亮, 逐字进度与右键调节, 六套预设配色
- 用户与本地数据: 邮箱验证码登录, 登录状态与听歌时长存 localStorage, 偏好, 喜欢, 最近与断点存 localStorage, 播放队列存 IndexedDB(浏览器不提供时退回 localStorage)


## 架构和技术

### Quick App
| 事项 | 技术 |
|:---:|:---:|
| 编程语言 | C++17 |
| 图形化 | Qt 6 Quick / QML |
| 多媒体 | Qt Multimedia |
| 网络 | Qt Network |
| 标签读取 | TagLib(静态链接) |
| 构建系统 | CMake |

### Web

| 事项 | 技术 |
|:---:|:---:|
| 编程语言 | TypeScript |
| 框架 | Nuxt 4 与 Vue 3 |
| 渲染 | 静态生成, 纯客户端渲染 |
| 界面 | 手写 CSS 与 CSS Modules |
| 本地存储 | localStorage 与 IndexedDB |


## 目录结构
```
Crying-Music/
├── .github/workflows/      # GitHub Actions 工作流(静态站点部署, Quick App 发布)
├── src/                    # 源码目录
│   └── quick_app/          # Quick App 桌面端(其余内部结构见 src/quick_app/README.md)
│       └── .qtcreator/     # Qt Creator 工程用户文件(被 git 追踪)
├── site/                   # 网页客户端(Nuxt 工程, 内部结构见 site/README.md)
├── scripts/                # 通用辅助脚本(见 scripts/README.md)
├── docs/                   # 开发参考文档
├── .gitignore              # Git 忽略配置
├── README.md               # 项目说明文档
├── README_en-US.md         # 英文说明文档
├── version.index.md        # 版本号索引
├── COMMERCIAL.md           # 商业授权联系方式
├── LICENSE                 # 许可证
└── COPYRIGHT               # 版权信息
```


## 源码目录索引
- [Quick App](./src/quick_app/README.md)
- [网页客户端](./site/README.md)


## 版权信息

Copyright &copy; 2026 JularDepick

详见 [COPYRIGHT](./COPYRIGHT)


## 许可证

本仓库采用 [AGPL-3.0 许可证](./LICENSE)

按 AGPL-3.0 第 6 条, 本程序的 Corresponding Source(对应源码)发布于本仓库: https://github.com/JularDepick/Crying-Music

各子模块的第三方组件声明与相关义务见对应子模块的 README(如 [Quick App](./src/quick_app/README.md))
