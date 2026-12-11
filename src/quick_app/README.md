# Crying-Music Quick App

[简体中文]
| [English](./README_en-US.md)

# 功能特性

- 音乐库: 手动添加或扫描本地文件夹, 用 TagLib 读取标签里的歌名, 歌手, 专辑与内嵌封面和内嵌歌词, 缺标签时回退文件名并做元数据探测, 本地和下载页分本地歌曲, 下载歌曲与正在下载三个标签
- 播放: 播放暂停, 上下曲, 进度拖动, 音量与静音(取消静音时恢复静音前的音量), 播放顺序切换, 播放列表, 断点与音量落盘恢复
- 喜欢与最近: 单曲喜欢标记与最近播放列表, 随存储目录落盘
- 在线曲库: 元信息与清单由仓库的 online-data 分支托管, 首页推荐封面网格, 流式播放与下载, 封面, 歌词与音频缓存, 已下载曲目缺失封面与歌词时静默补全
- 搜索: 顶栏关键字搜索, C++ 侧精确与模糊两路召回与统一排序
- 歌词页: 全屏覆盖层, 逐行高亮, 增强歌词的逐字进度, 右键四项(字号, 颜色, 显示位置, 偏移), 在线歌词边下边显
- 桌面悬浮歌词: 独立悬浮窗, 可调显示行数(单行或双行, 双行时预告下一行), 字体, 字号倍率(按歌词页基准字号换算), 歌词颜色(预设档位与自定义取色), 底色不透明度, 当前行逐字进度, 位置记忆并在显示器变化后夹回屏内, 位置可复位, 可锁定鼠标穿透, 开关入口为播放栏, 系统托盘与设置页, 右键悬浮窗直达设置页的桌面歌词分类
- 系统托盘: 菜单含正在播放, 播放暂停, 上一曲, 下一曲, 播放顺序(随机, 顺序, 单曲循环与列表循环四档), 静音, 喜欢, 显示或隐藏桌面歌词, 锁定桌面歌词, 打开歌词页, 设置, 主题, 关于与许可, 显示或隐藏主窗口与退出
- 设置: 五组分类(播放与下载, 歌词与缓存, 桌面歌词, 按键绑定, 关于与许可), 在线播放策略, 下载命名两档(歌名-歌手, 歌手-歌名), 下载目录, 封面缓存生命周期与立即清理, 音频缓存上限与立即清理, 歌词增强开关, 过渡动画与 GPU 硬件加速两个开关, 六个播放控制动作的快捷键可自定义, 界面字体与歌词页歌词字体与悬浮歌词字体三项可分别切换(默认跟随系统)
- 主题: 六套预设配色(四套亮色与两套深色), 选择落盘为界面偏好
- 用户: 邮箱验证码登录, 无需注册, 登录状态落盘保留 7 天, QQ 号邮箱自动缓存并展示 QQ 头像, 累计听歌时长换算用户等级并定时上报, 未登录不影响听歌
- 快捷键: 空格播放暂停, Ctrl+空格停止, Ctrl+Alt+, 切上一曲, Ctrl+Alt+. 切下一曲, Ctrl+上下调音量
- 播放列表面板: 主界面与歌词页各一份实例, 播放列表共享, 开关互不干扰

# 架构和技术

| 事项 | 技术 |
|:---:|:---:|
| 编程语言 | C++17 |
| 图形化 | Qt 6 Quick / QML(QtQuick.Controls.Basic) |
| 多媒体 | Qt Multimedia(MediaPlayer / AudioOutput) |
| 网络 | Qt Network(QNetworkAccessManager) |
| 标签读取 | TagLib 2.3.2(静态链接, 预构建产物随源码携带在 external/taglib) |
| 系统托盘 | Qt Widgets(QSystemTrayIcon / QMenu) |
| 构建系统 | CMake |
| 工具链 | MinGW 64-bit |

# 目录结构

```
quick_app/
├── CMakeLists.txt         # CMake 构建配置
├── defines.hpp            # 宏定义
├── main.cpp               # 程序入口
├── Main.qml               # QML 主界面
├── DesignTask.md          # 设计任务
├── README.md              # 中文说明
├── README_en-US.md        # 英文说明
├── LICENSE                # 项目许可全文(与仓库根目录同名文件一致)
├── COPYRIGHT              # 版权信息(与仓库根目录同名文件一致)
├── LICENSE.Qt             # Qt 许可全文(GPLv3 与 LGPLv3)与 Qt 版权声明
├── LICENSE.FDL            # GNU 文档许可(本项目不分发 Qt 文档)
├── LICENSE.FFmpeg         # FFmpeg 后端的 LGPL-2.1 许可全文
├── THIRD-PARTY-NOTICES.md # 第三方组件声明(中文): Qt 与其内置组件, FFmpeg 多媒体后端与静态链接的 TagLib 的许可归属与源码获取
├── resource.qrc           # qrc 资源清单(许可文本以 licenses/ 为别名嵌入)
├── resource.rc            # Windows 资源文件
├── favicon.png            # 应用图标
├── favicon.ico            # Windows 图标
├── reference.png          # 界面参考图
├── .qtcreator/            # Qt Creator 工程用户文件(CMakeLists.txt.user, 被 git 追踪)
├── assets/                # SVG 图标(assets/iconfont 下按界面分区)
├── components/            # C++ 辅助组件
├── qml/                   # QML 组件与单例
├── external/              # 随源码携带的第三方预构建产物(TagLib 2.3.2 的公开头文件, 静态库, CMake 包配置与上游许可原文)
└── scripts/               # 辅助脚本(发布打包与本地运行辅助)
```

# 版本号索引
- 全量出现位置见 [version.index.md](../../version.index.md)(中文)

# 开源许可与第三方声明

本程序以动态链接方式使用 Qt, Qt 按 GNU LGPL version 3 授权

| 事项 | 说明 |
|:---:|:---:|
| 使用的框架 | Qt 6.11.1, 以动态库形式随程序分发 |
| Qt 许可 | GNU LGPL version 3, 本程序按 LGPLv3 使用其 LGPL 授权部分 |
| Qt 版权 | Copyright (C) The Qt Company Ltd. and contributors |
| 许可全文 | 见本目录 [LICENSE.Qt](./LICENSE.Qt), 内含 GNU GPLv3 与 GNU LGPLv3 全文以及 Qt 版权声明 |
| Qt 源码获取 | https://download.qt.io/official_releases/qt/6.11/6.11.1/ , 该链接不可用时向项目作者索取 |
| 修改与重新链接 | Qt 以独立的动态库形式分发, 使用者可以自行替换程序目录下的 Qt 动态库, 用修改后的版本重新链接并运行本程序; 本程序不静态链接 Qt, 不以任何方式阻止这种替换 |
| 本项目许可 | GNU AGPL version 3, 全文见本目录 [LICENSE](./LICENSE) , 版权见 [COPYRIGHT](./COPYRIGHT) , 对应源码见 https://github.com/JularDepick/Crying-Music , 该源码即 AGPL-3.0 第 6 条所指的对应源码, 可用于重建与重新链接本程序 |
| 可替换性 | Qt 以动态库形式随程序分发, 用户可自行替换应用目录下的 Qt 动态库 |
| 其它第三方组件 | Qt 及其内置第三方组件(如 zlib, libpng, FreeType, HarfBuzz, PCRE2), 多媒体后端的 FFmpeg, 以及静态链接的 TagLib 见本目录 [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md); FFmpeg 的 LGPL-2.1 全文见 [LICENSE.FFmpeg](./LICENSE.FFmpeg), TagLib 的双许可全文随包为 LICENSE.TagLib-LGPL 与 LICENSE.TagLib-MPL, 上述文件都随发布包分发 |
