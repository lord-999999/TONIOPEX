# ⚡ TONIOPEX

**TONIOPEX** is an all-in-one, offline-capable **Web Hub** built for fun, conversation, utilities, gaming, and learning. Designed with a sleek glassmorphic interface and installable as a Progressive Web App (PWA), it lets you launch, switch between, and unload multiple web apps, 3D games, AI chat tools, and offline utilities from a single workspace.

---

## 🌐 Live Deployments

* **Primary (Vercel):** https://toniopex.vercel.app
* **Mirror (GitHub Pages):** https://lord-999999.github.io/TONIOPEX

---

## 📦 Included Modules & Apps

### 🤖 AI & Prompts
* **Palrhea AI** (`apps/ai-chat/PALRHEA_AI.html`) — Interactive AI assistant and chat interface.
* **Prompt Library** (`apps/ai-chat/prompts.html`) — Access Google Gemini from TONIOPEX.

### 💬 Messaging & Community
* **The Commons** (`apps/messaging/The-Commons-Official.html`) — Community chat hub.
* **Discussion Board** (`apps/messaging/board.html`) — Topic threads and announcements.

### 🎮 3D & Arcade Games
* **Zorvane Rift** (`games/multiplayer/ZORVANE-RIFT.html`) — 3D third-person shooter and battle royale with multiplayer, vehicles, pets, and gloo walls.
* **Gloo Strike** (`games/singleplayer/Gloo-strike-op-max-v2.2.0.html`) — Tactical 3D singleplayer arena shooter.
* **Jet Squad** (`games/singleplayer/jet-squad.html`) — Aerial combat arcade game.
* **QuizBlitz** (`games/singleplayer/QuizBlitz.html`) — Fast-paced trivia and quiz challenge.
* **Game Arcade Hub** (`games/games.html`) — Central directory for all mini-games.

### 🎵 Music & Media
* **Crate Offline Music Player** (`apps/music/crate—offline music player.html`) — Local audio playback without an internet connection.
* **Music Hub** (`apps/music/music.html`) — Audio player and media dashboard.

### 🛠️ Utilities & Developer Tools
* **HTML5 Editor** (`apps/tools/html5_Editor.html`) — Offline split-screen HTML5 code editor with live preview and mobile console.
* **Markdown Editor** (`apps/tools/markdown.html`) — Offline Markdown editor with HTML export.
* **Logo Forge** (`apps/tools/logo-forge.html`) — Offline vector logo design studio.
* **Logo Forge Encoder** (`apps/tools/logo-forge-encoder.html`) — Offline SVG-to-Base64 encoder for favicons and app icons.
* **Scientific Calculator** (`apps/tools/calc.html`) — Offline calculator with graphing abilities and 3D sandbox.
* **Gloo Strike Customiser** (`apps/tools/gloo-strike-character-customize.html`) — Character appearance and loadout customiser.

### 📘 Learning
* **Learn HTML** (`apps/learning/html-guide.html`) — Offline HTML tutorials, tag references, and interactive examples.

---

## ✨ Key Features

* **Persistent Multi-Tab Stage:** Keep multiple modules loaded in the background while switching tabs, or click **Unload all modules** to free memory instantly.
* **Offline-First PWA:** Uses `manifest.json` and `sw.js` to cache the hub and all modules so everything runs smoothly offline.
* **Responsive Navigation & Shortcuts:** Collapsible drawer menu with tap-outside-to-close support and keyboard toggle (`M`).

---

## 🚀 Setup & Deployment

### Run Locally
> **Note:** Service Workers and PWA installation require HTTP/HTTPS rather than opening `index.html` directly via `file://`.

1. **Clone the repository:**
   ```bash
   git clone https://github.com
   cd TONIOPEX
   ```
2. **Start a local server** (pick any one method):
   * **Node.js:**
     ```bash
     npx serve .
     ```
   * **Python 3:**
     ```bash
     python -m http.server 8080
     ```
   * **VS Code:** Right-click `index.html` and select **Open with Live Server**.
3. Open `http://localhost:8080` (or the port shown in your terminal) in your browser.

### Install as an App (PWA)
1. Visit https://toniopex.vercel.app or https://lord-999999.github.io/TONIOPEX in Chrome, Edge, or Safari.
2. Click the **Install** icon in the browser address bar (or **Share → Add to Home Screen** on iOS/Android).
3. Launch **TONIOPEX** directly from your home screen or desktop—all cached games and tools will work offline.

### Project Structure
```text
TONIOPEX/
├── index.html          # Main hub shell, sidebar drawer & module router
├── manifest.json       # PWA install metadata & icons
├── sw.js               # Service Worker for offline asset caching
├── icon.svg            # App shortcut icon
├── apps/
│   ├── ai-chat/        # Palrhea AI & Google Gemini link
│   ├── learning/       # Learn_HTML5, prepforge_ng_v3 & code-quest
│   ├── messaging/      # The Commons & boards
│   ├── music/          # Crate & music players
│   └── tools/          # Editors, Logo Forge, Calculator, markdown editor with live preview, SVG b64 encoder & Character Customisers
└── games/
    ├── multiplayer/    # Zorvane Rift, Gloo Srike Multiplayer
    └── singleplayer/   # Gloo-strike-op-max-v2.2.0.html, Jet Squad, QuizBlitz, Loyalty, chessy, Gun Runner & ZORVANE RIFT
```

---

## 👥 Creators & Credits

* **Al-amin Opemipo Abisiga** — https://lord-999999/lord-999999
* **Bello Maryam Tonica** — https://www.youtube.com/@Tonicab005
* **PALMEGA** — https://PALMEGA/PALMEGA
