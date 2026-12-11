# Crying-Music Quick App

[简体中文](./README.md)
| [English]

# Features

- Music library: add files by hand or scan a local folder, read title, artist, album, embedded cover and embedded lyrics from the tags with TagLib, fall back to the file name and metadata probing when tags are missing, the local and download page splits into three tabs: local songs, downloaded songs and downloading
- Playback: play/pause, previous/next, seek, volume and mute (unmuting restores the volume used before the mute), play modes, playlist, restore the last position and volume on start
- Liked and recent: per song like flag and recent playback list, saved with the storage directory
- Online library: meta and manifest hosted on the online-data branch of this repository, recommendation grid on the home page, streaming playback and download, covers, lyrics and audio cached, silent backfill of the missing covers and lyrics of downloaded songs
- Search: top bar keyword search, exact and fuzzy recall plus unified ranking on the C++ side
- Lyrics page: full screen overlay, line highlight, per word progress for enhanced lyrics, four context menu items (font size, color, display position, offset), streaming lyrics shown while downloading
- Desktop floating lyrics: a separate floating window, adjustable line count (a single line, or two lines with the next line previewed), font, font scale (converted from the lyrics page base size), lyric color (presets and custom color picking), background opacity, per word progress on the current line, position remembered and clamped back on screen when displays change, position reset, lock for mouse pass-through, toggled from the player bar, the system tray and the settings page, right-clicking the floating window jumps to the desktop lyrics category of the settings page
- System tray: menu with now playing, play/pause, previous, next, play order (shuffle, sequential, single repeat and list repeat), mute, like, show or hide desktop lyrics, lock desktop lyrics, open the lyrics page, settings, themes, about and license, show or hide the main window and quit
- Settings: five categories (playback and download, lyrics and cache, desktop lyrics, key bindings, about and license), online play strategy, two download naming templates (title-artist, artist-title), download folder, cover cache lifetime and immediate cleanup, audio cache limit and immediate cleanup, lyrics enhancement switch, transition animation and GPU hardware acceleration switches, rebindable shortcuts for six playback actions, three font preferences (UI font, lyrics page font, floating lyrics font) that can be switched independently and follow the system font by default
- Themes: six preset color schemes (four light and two dark), the choice is saved as a UI preference
- User: email code login without registration, login kept on disk for 7 days, QQ mailboxes get a cached QQ avatar, listening time is converted to a user level and reported periodically, playback is unaffected when signed out
- Shortcuts: Space for play/pause, Ctrl+Space to stop, Ctrl+Alt+, and Ctrl+Alt+. for previous and next, Ctrl+Up and Ctrl+Down for volume
- Playlist panel: one instance on the main window and one on the lyrics page, shared playlist, independent switches

# Architecture and Technology

| Item | Technology |
|:---:|:---:|
| Programming Language | C++17 |
| GUI | Qt 6 Quick / QML (QtQuick.Controls.Basic) |
| Multimedia | Qt Multimedia (MediaPlayer / AudioOutput) |
| Network | Qt Network (QNetworkAccessManager) |
| Tag reading | TagLib 2.3.2 (statically linked, prebuilt artifacts shipped with the source in external/taglib) |
| System tray | Qt Widgets (QSystemTrayIcon / QMenu) |
| Build System | CMake |
| Toolchain | MinGW 64-bit |

# Directory Structure

```
quick_app/
├── CMakeLists.txt         # CMake build configuration
├── defines.hpp            # Global macros
├── main.cpp               # Entry point
├── Main.qml               # Main QML UI
├── DesignTask.md          # Design tasks
├── README.md              # Chinese documentation
├── README_en-US.md        # English documentation
├── LICENSE                # Full project license (same as the file in the repository root)
├── COPYRIGHT              # Copyright information (same as the file in the repository root)
├── LICENSE.Qt             # Full Qt license texts (GPLv3 and LGPLv3) and Qt copyright notice
├── LICENSE.FDL            # GNU Free Documentation License (Qt documentation is not distributed here)
├── LICENSE.FFmpeg         # Full LGPL-2.1 license text of the FFmpeg backend
├── THIRD-PARTY-NOTICES.md # Third party notices (Chinese only): license attribution and source availability for Qt and the components bundled with it, the FFmpeg multimedia backend and the statically linked TagLib
├── resource.qrc           # Qt resource manifest (license texts embedded under the licenses/ alias)
├── resource.rc            # Windows resource file
├── favicon.png            # Application icon
├── favicon.ico            # Windows icon
├── reference.png          # UI reference image
├── .qtcreator/            # Qt Creator project user files (CMakeLists.txt.user, tracked by git)
├── assets/                # SVG icons (grouped by UI area under assets/iconfont)
├── components/            # C++ helper components
├── qml/                   # QML components and singletons
├── external/              # Third party prebuilt artifacts shipped with the source (TagLib 2.3.2 public headers, static library, CMake package config and upstream license texts)
└── scripts/               # Helper scripts (release packaging and local run helpers)
```

# Version Index
- Every location is listed in [version.index.md](../../version.index.md) (Chinese only)

# Licensing and Third Party Notices

This program uses Qt through dynamic linking, Qt is licensed under GNU LGPL version 3

| Item | Description |
|:---:|:---:|
| Framework | Qt 6.11.1, distributed as dynamic libraries with the program |
| Qt license | GNU LGPL version 3, this program uses the LGPL licensed parts under LGPLv3 |
| Qt copyright | Copyright (C) The Qt Company Ltd. and contributors |
| License text | See [LICENSE.Qt](./LICENSE.Qt) in this directory, it contains the full GNU GPLv3 and GNU LGPLv3 texts and the Qt copyright notice |
| Qt source code | https://download.qt.io/official_releases/qt/6.11/6.11.1/ , ask the project author if the link is unavailable |
| Modify and relink | Qt ships as separate dynamic libraries, so anyone may replace the Qt libraries in the program directory, relink with a modified build and run this program; the program does not link Qt statically and does not prevent such a replacement |
| Project license | GNU AGPL version 3, full text in [LICENSE](./LICENSE) , copyright in [COPYRIGHT](./COPYRIGHT) , corresponding source at https://github.com/JularDepick/Crying-Music , that source is the Corresponding Source under section 6 of AGPL-3.0 and can be used to rebuild and relink this program |
| Replaceability | Qt is distributed as dynamic libraries, users may replace the Qt libraries in the application directory |
| Other third party components | See [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md) in this directory (Chinese only) for Qt and the components bundled with it (such as zlib, libpng, FreeType, HarfBuzz, PCRE2), for the FFmpeg multimedia backend and for the statically linked TagLib; the full LGPL-2.1 text of FFmpeg is in [LICENSE.FFmpeg](./LICENSE.FFmpeg), the dual license texts of TagLib ship as LICENSE.TagLib-LGPL and LICENSE.TagLib-MPL, all of these files are shipped with the release package |
