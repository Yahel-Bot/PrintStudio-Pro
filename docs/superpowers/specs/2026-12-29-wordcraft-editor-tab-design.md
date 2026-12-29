# Design: Embedded WordCraft Text Editor Tab in PrintStudio Pro

**Date:** 2026-12-29  
**Project:** PrintStudio Pro (`C:\Users\yahel\YARS_Smart_Printer_Pro`)  
**Source Editor:** WordCraft v0.22.0 (`C:\Users\yahel\Downloads\wordcraft-main\wordcraft-main`)

---

## 1. Intent & Why

In a busy print shop, operators often need to type, format, or adjust customer documents (`.docx`, `.doc`, `.odt`, `.rtf`, `.txt`, `.md`) while simultaneously serving other clients who arrive with files to scan, price, and print.

Today, PrintStudio Pro has a sidebar button (`📝 Editor estilo Word`) wired to `bin/wordcraft-cli.exe run`, which is only a headless CLI tool and does not launch a graphical editor. Adding a full, smooth, Word-like GUI editor inside its own **persistent tab** in PrintStudio Pro lets the operator switch seamlessly between **Escáner y Precios**, **Editor Word**, and **Corte Diario** without losing loaded print jobs, losing an open document, or introducing lag.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- Add a dedicated **📝 Editor Word** tab in PrintStudio Pro's top navigation bar alongside *Escáner y Precios* and *Corte Diario y Reporte*.
- Run the real WordCraft GUI (`apps/wordcraft-web`, WebAssembly + WebGPU/WebGL2) smoothly inside that tab with full Word-like capabilities (ribbon, styles, tables, `.docx`/`.doc`/`.odt`/`.rtf` open & save, PDF export, print).
- Preserve state across tab switches: switching to *Escáner y Precios* to handle another client never clears the open WordCraft document, and switching to *Editor Word* never clears loaded scanner files, quantities, rotations, or pricing.
- Keep PrintStudio Pro fast and lag-free:
  - **Lazy-load** the editor only when the user first opens the tab (zero extra startup time).
  - Keep the editor mounted-but-hidden (`display: none`) when another tab is active so Chromium pauses `requestAnimationFrame` (~0% background CPU/GPU).
- Reuse the existing sidebar button (`📝 Editor estilo Word`) so clicking it switches cleanly to the **Editor Word** tab instead of invoking the headless CLI.
- Ensure the editor works identically in both development (`npm run dev`) and packaged Electron builds (`npm run build`).

### Non-Goals
- Rebuilding or redesigning PrintStudio Pro's existing UI, color palettes, ticket generator, pricing scales, or SQLite learning engine.
- Replacing `office_bridge.py` or changing how existing `.docx`/PDF files are converted in the scanner.
- Modifying WordCraft's Rust source code (we compile it cleanly as-is from `C:\Users\yahel\Downloads\wordcraft-main\wordcraft-main`).

### Anti-Goals (What Would Make This a Failure)
- Lag, stutter, or high CPU/GPU usage in *Escáner y Precios* when the editor tab is inactive.
- Losing loaded print files or an unsaved Word document when switching tabs.
- Breaking any existing PrintStudio Pro feature (Hotspot QR, mobile upload, live preview, ticket modal, SQLite sales/learning model, auto-updater).

---

## 3. Constraints

- **Golden Rule of PrintStudio Pro:** Never alter the existing visual design, palettes, ticket generator, B/N volume pricing tiers, or stable IPC channels.
- **Runtime:** Electron 31 (`NODE_MODULE_VERSION 125`), React 18, TypeScript, Vite, Express 5 on port `3500`.
- **Offline-first:** PrintStudio Pro runs in print shops with or without internet. All WordCraft WebAssembly assets must be bundled locally and served from `http://127.0.0.1:3500/wordcraft/` (no external CDN dependencies).
- **Secure Context:** Serving from `http://127.0.0.1:3500/wordcraft/` (loopback) qualifies as a secure context in Electron/Chromium, enabling WebGPU, Clipboard API, and `queryLocalFonts()` (Windows installed fonts).

---

## 4. Approaches Considered

### Approach 1: Embedded `wordcraft-web` in a Persistent Lazy-Loaded `<iframe>` Tab *(Selected)*
- **How:** Build `apps/wordcraft-web` via `trunk build --release` into a static bundle inside PrintStudio Pro (`wordcraft-web/`), serve it from Express (`server.js`) at `/wordcraft/` with explicit `application/wasm` MIME type, and render it in a lazy-loaded, persistent `<iframe>` inside a new `'editor'` tab in `src/App.tsx`.
- **Trade-offs:** Requires a one-time Rust `wasm32-unknown-unknown` + `trunk` build and adds ~13 MB to the packaged app; runs in WebAssembly (near-native GPU speed via WebGPU/WebGL2).
- **Why selected:** Directly delivers the in-app tab workflow with zero lag when hidden, preserves all PrintStudio Pro modals/toasts naturally above the tab, and works offline in both dev and packaged `.exe` builds.

### Approach 2: Electron `WebContentsView` (Isolated Native View)
- **How:** Host `wordcraft-web` in a separate Electron `WebContentsView` positioned over the tab area.
- **Trade-offs:** Guaranteed separate OS renderer process, but native Electron views always render above HTML modals (Ticket modal, Big QR modal, Toasts), requiring fragile hide/show synchronization across every overlay.

### Approach 3: Native Desktop App (`wordcraft.exe`)
- **How:** Build `apps/wordcraft` into `bin/wordcraft.exe` and launch it externally.
- **Trade-offs:** Maximum native speed, but opens as a separate Windows window instead of an in-app tab, which fails the core requirement.

---

## 5. Architecture & Detailed Design

### 5.1 Build & Asset Packaging
1. Add the Rust `wasm32-unknown-unknown` target and install `trunk` (one-time toolchain setup).
2. Build `C:\Users\yahel\Downloads\wordcraft-main\wordcraft-main\apps\wordcraft-web` with `trunk build --release` (produces `dist/web/` containing `index.html`, `wordcraft-web-<hash>.js`, and `wordcraft-web-<hash>_bg.wasm`).
3. Copy the compiled static output into `C:\Users\yahel\YARS_Smart_Printer_Pro\wordcraft-web\`.
4. Add `"wordcraft-web/**/*"` to `build.files` in `package.json` so `electron-builder` bundles it in both portable and NSIS installer builds. (Keep `wordcraft-web/` in `.gitignore` or committed per repo preference — builder will verify repo conventions.)

### 5.2 Local Express Serving (`server.js`)
- Mount a dedicated static route `app.use('/wordcraft', ...)` in `server.js` serving `path.join(__dirname, 'wordcraft-web')`:
  - Explicitly set `Content-Type: application/wasm` for `.wasm` files so Chromium stream-compiles the module at maximum speed.
  - Set `Cache-Control: public, max-age=31536000, immutable` on hashed `.wasm`/`.js` files and `no-cache` on `index.html`.
  - Add a health/availability endpoint `GET /wordcraft/status` returning `{ available: boolean }` so the React UI can show a clean error message if assets are missing.

### 5.3 Persistent Lazy-Loaded Tab (`src/App.tsx` & `src/index.css`)
- Extend `activeTab` union type from `'scan' | 'history'` to `'scan' | 'editor' | 'history'`.
- Add a 3rd tab button in `.header-nav > .tabs`:
  - `📝 Editor Word` → sets `activeTab = 'editor'` and `hasOpenedEditor = true`.
- Update the existing sidebar button (`📝 Editor estilo Word`) to switch directly to the `'editor'` tab (`setHasOpenedEditor(true); setActiveTab('editor')`) instead of invoking the headless `wordcraft-cli.exe`.
- **Tab Visibility & State Preservation:**
  - Keep the Scanner tab, History tab, and Editor tab cleanly separated:
    - All Scanner state (`files`, `analysisResults`, `selectedPage`, `copies`, etc.) already lives in `App` state, so switching away from `'scan'` and back preserves every loaded file and setting.
    - Once `hasOpenedEditor` is `true`, render the Editor container (`<div className="editor-tab-container" style={{ display: activeTab === 'editor' ? 'flex' : 'none' }}>`) persistently in the DOM so the WordCraft `<iframe>` is **never unmounted** on tab switches.
  - When `activeTab !== 'editor'`, `display: none` causes Chromium to pause the iframe's animation frames, keeping CPU/GPU overhead near zero.
- **Slim Editor Control Bar (top of the Editor tab):**
  - Matches PrintStudio Pro's existing dark/light theme variables (`var(--bg-panel)`, `var(--border-color)`, etc.).
  - Displays:
    - Renderer toggle: **WebGPU (Auto)** vs **Modo Compatible (WebGL2)** (appends `?webgl` to the iframe URL if a machine has GPU driver quirks).
    - **Recargar Editor** button (reloads the iframe cleanly if ever needed).
    - Quick note/tip showing that files saved/exported can be loaded right into *Escáner y Precios* (or dragged in).
- **Iframe attributes:**
  - `src="http://127.0.0.1:3500/wordcraft/"` (or `?webgl` when compatibility mode is toggled).
  - `allow="fullscreen; clipboard-read; clipboard-write; local-fonts"`
  - `style={{ width: '100%', height: '100%', border: 0 }}`

### 5.4 Left to the Builder
- Clean up or leave `open-wordcraft` IPC handler backward-compatible in `index.js`/`preload.js` (no breaking IPC removals).
- Verify Electron's default download behavior when clicking **Save / Export PDF** inside the embedded WordCraft iframe (so Electron triggers a clean native Save dialog or saves cleanly without opening blank popup windows).
- Run `npm run typecheck` (`tsc --noEmit`), `vite build`, and launch inside Electron (`npm run dev` or `electron .`) to verify:
  1. App starts without loading WordCraft (fast startup).
  2. Clicking **📝 Editor Word** loads the full WordCraft GUI smoothly.
  3. Loading files in *Escáner y Precios*, switching to *Editor Word*, typing a document, switching back to *Escáner y Precios*, and switching back to *Editor Word* preserves **both** states with zero lag.
  4. Existing modals (Ticket, Big QR) and pricing calculations remain 100% intact.
