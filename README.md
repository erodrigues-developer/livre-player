# Livre Player

`Livre Player` is a cross-platform Electron desktop app for IPTV (Xtream) playlists, with a premium media-library UX for **Live TV**, **Movies**, and **Series**.

It includes an integrated player, local cache, Live TV EPG support, and per-playlist playback persistence (`continue watching` for movies/episodes and `recent channels` for live).

## License

This project is licensed under the **MIT License**. See [LICENSE](LICENSE).

## Features

### Playlist management

- Add playlists with:
  - playlist name
  - username
  - password
  - base URL or full Xtream/M3U URL
- Saved playlists with:
  - open list
  - refresh list data
  - clear cache
  - remove list
- Delete confirmation dialog for destructive actions.

### Media library

- Tabs for:
  - Live TV
  - Movies
  - Series
- Category filter per tab.
- Global search across visible tab items.
- Cached content loading for fast startup.
- Manual refresh to fetch fresh data from provider APIs.

### Player

- Integrated video player in-app.
- Live streaming support (HLS/M3U8 and TS fallback).
- Local stream proxy for compatibility with providers.
- Fullscreen, close, reload actions.
- Playback state highlighting on cards.

### Live TV

- Click-to-play direct behavior (optimized for channel zapping).
- Live EPG (`Now` / `Next`) for current channel when available.
- Recent channels section (`Canais recentes`) inside the active list context.

### Movies and series details flow

- Movies and series open a **details modal** before playback.
- Movies:
  - `Watch now`
  - `Continue watching` (when progress exists)
  - `Watch from start`
- Series:
  - season selector
  - episode list
  - compact episode labels
  - in-progress episode highlight
  - `Continue Txx:Exx` when progress exists

### Continue watching (per playlist)

- Progress is isolated by playlist ID.
- Rules:
  - save only after 30s watched
  - update periodically during playback
  - update on pause / close / switch content
  - remove from continue list when near completion (>=95%)
- Sections shown only inside active list tabs:
  - `Canais recentes` (Live)
  - `Continuar filmes` (Movies)
  - `Continuar séries` (Series)
- Continue/recent sections are automatically hidden when:
  - search query is active
  - category filter is not `All categories`

## Tech stack

- [Electron](https://www.electronjs.org/)
- [hls.js](https://github.com/video-dev/hls.js)
- Vanilla HTML/CSS/JS renderer
- LocalStorage for playlists/cache/progress persistence

## Requirements

- Node.js 20+
- npm 10+

## Installation

```bash
npm install
```

## Run

### Standard run

```bash
npm start
```

### Development mode (auto-restart)

```bash
npm run dev
```

`electronmon` is used in dev mode to restart Electron on file changes.

## Build / Packaging

This repository currently runs as a source-based Electron app (`npm start` / `npm run dev`).

If you want distributable installers/binaries (`.exe`, `.dmg`, `.AppImage`, etc.), add a packager such as `electron-builder` or `electron-forge` and configure platform targets in `package.json`.

## Project structure

```text
src/
  main.js                 # Electron main process + local stream proxy
  preload.js              # Secure IPC bridge
  renderer/
    index.html            # UI layout
    styles.css            # Visual system and components
    renderer.js           # App state, data flow, playback logic
```

## Data and caching

### Playlist content cache

- Saved per playlist in LocalStorage.
- Includes loaded categories and media lists.
- Reused on next open to avoid full refetch.

### Playback persistence

- Stored in LocalStorage and scoped by playlist.
- Includes:
  - movie progress
  - episode progress
  - live recent channels

## API expectations

The app targets providers exposing Xtream-style `player_api.php` endpoints, including:

- `get_live_streams`
- `get_vod_streams`
- `get_series`
- `get_live_categories`
- `get_vod_categories`
- `get_series_categories`
- `get_series_info`
- `get_short_epg` (optional/best effort)

## Important notes

- EPG availability depends on provider quality and may be unavailable/unstable.
- Live channel playback can vary by provider implementation and token behavior.
- This project does **not** ship IPTV content. It is only a playlist/media client.
- You are responsible for using legally authorized IPTV sources.
