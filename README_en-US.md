<div align="center">

# Crying-Music

[![Version](https://img.shields.io/badge/Version-0.1.0-red)](./version.index.md)
[![Copyright](https://img.shields.io/badge/Copyright-JularDepick-0066AA)](./COPYRIGHT)
[![License](https://img.shields.io/badge/License-AGPL--3.0-orange)](./LICENSE)

[简体中文](./README.md)
| [English]

</div>

---

A desktop music player built as an implementation of mainstream players, with the whole UI drawn by Qt Quick / QML, plus a [web client](./site/README.md) generated as a Nuxt static site in the same repository


## Features

### Quick App

- Music library: add files by hand or scan a local folder, read title, artist, album, embedded cover and embedded lyrics from the tags, then list them
- Likes and recents: per track like marks and a recent play list, saved with the storage directory
- Playback: play/pause, previous/next, seek, volume and mute, play modes, playlist and resume from the last position
- Online library: recommendation grid on the home page, streaming playback and download, covers and lyrics cached on disk, played tracks cached whole for reuse when downloading
- Search: top bar keyword search with exact and fuzzy matching, results can be played directly
- Lyrics page: full screen lyrics, line highlight, per word progress for enhanced lyrics, online lyrics shown while downloading, a context menu for font size, color, display position and offset
- Desktop floating lyrics: a separate floating window, adjustable line count (single line or a two line preview), font, font size, color and background opacity, its dragged position is remembered and clamped back on screen when displays change, it can be locked to pass mouse input through, toggled from the player bar, the system tray and the settings page, right clicking the window opens the desktop lyrics category in settings
- System tray: menu with now playing, play/pause, previous, next, play order, mute, like, show or hide desktop lyrics, lock desktop lyrics, open the lyrics page, settings, theme, about and license, show or hide the main window and quit
- Settings and themes: five settings categories (playback and download, lyrics and cache, desktop lyrics, key bindings, about and license), online play strategy, download naming and folder, cover and audio cache limits and cleanup, lyrics enhancement switch, separate fonts for the interface, the lyrics page and the floating lyrics, transition animation and GPU acceleration switches, rebindable shortcuts for six playback actions, six preset color schemes (four light and two dark)
- User: email code login without registration, login kept locally for 7 days, QQ mailboxes get a cached QQ avatar, listening time is converted to a user level and reported periodically, browsing and playback are unaffected when signed out
- Shortcuts: Space for play/pause, Ctrl+Space to stop, Ctrl+Alt+, and Ctrl+Alt+. for previous and next, Ctrl+Up and Ctrl+Down for volume

### Web

- Online library: shares the online manifest with the desktop app, recommendation grid and top bar search on the home page, covers and lyrics cached in the browser
- Playback: player bar and playlist panel, global shortcuts
- Lyrics and themes: full screen lyrics page with line highlight, per word progress and context menu adjustments, six preset color schemes
- Local data: no login, preferences, likes, recents and the last position live in localStorage, the play queue lives in IndexedDB (falls back to localStorage when the browser does not provide it)


## Architecture and Technology

### Quick App
| Item | Technology |
|:---:|:---:|
| Programming Language | C++17 |
| GUI | Qt 6 Quick / QML |
| Multimedia | Qt Multimedia |
| Network | Qt Network |
| Tag reading | TagLib (statically linked) |
| Build System | CMake |

### Web

| Item | Technology |
|:---:|:---:|
| Programming Language | TypeScript |
| Framework | Nuxt 4 and Vue 3 |
| Rendering | static generation, client side only |
| GUI | hand written CSS and CSS Modules |
| Local storage | localStorage and IndexedDB |


## Directory Structure
```
Crying-Music/
├── .github/workflows/      # GitHub Actions workflows (static site deployment, Quick App release)
├── src/                    # Source directory
│   └── quick_app/          # Quick App desktop app (see src/quick_app/README_en-US.md for the rest of its structure)
│       └── .qtcreator/     # Qt Creator project user files (tracked by git)
├── site/                   # Web client (Nuxt project, see site/README.md for the rest of its structure)
├── scripts/                # Shared helper scripts (see scripts/README.md)
├── docs/                   # Documentation
├── .gitignore              # Git ignore configuration
├── README.md               # Project documentation (Chinese)
├── README_en-US.md         # Project documentation (English)
├── version.index.md        # Version index
├── COMMERCIAL.md           # Commercial licensing contact
├── LICENSE                 # License file
└── COPYRIGHT               # Copyright information
```


## Source Directory Index
- [Quick App](./src/quick_app/README_en-US.md)
- [Web client](./site/README.md)


## Copyright

Copyright &copy; 2026 JularDepick

See [COPYRIGHT](./COPYRIGHT) for details.


## License

This repository is licensed under the [AGPL-3.0 License](./LICENSE)

Under section 6 of AGPL-3.0, the Corresponding Source of this program is published in this repository: https://github.com/JularDepick/Crying-Music

Third party statements of each submodule live in that submodule's README (for example [Quick App](./src/quick_app/README_en-US.md))
