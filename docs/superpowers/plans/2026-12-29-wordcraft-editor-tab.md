# Embedded WordCraft Editor Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Embed WordCraft's WebAssembly GUI (`apps/wordcraft-web`) inside a persistent, lazy-loaded **📝 Editor Word** tab in PrintStudio Pro so operators can edit Word documents and seamlessly switch between clients/print jobs with zero lag.

**Architecture:** Compile `apps/wordcraft-web` with `trunk build --release` into `wordcraft-web/`, serve the static WASM bundle locally via PrintStudio Pro's existing Express server (`http://127.0.0.1:3500/wordcraft/` with `application/wasm` MIME type and proper caching), and mount it inside a dedicated React component (`src/components/WordCraftEditorTab.tsx`) that lazy-loads on first tab open and stays hidden via `display: none` when inactive so Chromium pauses rendering while preserving document state.

**Tech Stack:** Rust (`wasm32-unknown-unknown`, `trunk`), Electron 31, Express 5, React 18, TypeScript, Vite, Node built-in test runner (`node --test`).

**Spec:** [2026-12-29-wordcraft-editor-tab-design.md](file:///C:/Users/yahel/YARS_Smart_Printer_Pro/docs/superpowers/specs/2026-12-29-wordcraft-editor-tab-design.md)

## Global Constraints

- **Golden Rule of PrintStudio Pro:** Never alter existing visual design, palettes, ticket generator, B/N volume pricing tiers, SQLite learning engine, or existing IPC channels.
- **Offline-first:** All WordCraft WASM assets must be bundled locally under `wordcraft-web/` and served from `http://127.0.0.1:3500/wordcraft/` with zero external CDN dependencies.
- **Electron 31 Runtime:** `better-sqlite3` is compiled for Electron 31 (`NODE_MODULE_VERSION 125`); always run app smoke tests inside Electron (`electron .`), never `node index.js`.
- **Zero Startup Overhead:** WordCraft must NOT initialize until the user opens the **📝 Editor Word** tab (or clicks the sidebar **📝 Editor estilo Word** button).

## Review Focus

1. **Missing WASM bundle at runtime:** If `wordcraft-web/` is absent or incomplete, `GET /wordcraft/status` must return `{ available: false }` and the Editor tab must display a clear Spanish error state instead of a broken iframe or the mobile upload page.
2. **Express GET fallback hijacking `/wordcraft/*`:** Missing assets under `/wordcraft/` must return HTTP `404`, never fall through to `serveUploadPage` (`upload_client.html`).
3. **WASM MIME type & caching:** `.wasm` files must be served with `Content-Type: application/wasm` so Chromium stream-compiles them; `index.html` must use `Cache-Control: no-cache` while hashed `.wasm`/`.js` assets use `immutable`.
4. **State preservation across tab switches:** Switching `scan` → `editor` → `scan` → `history` → `editor` must never unmount the `<iframe>` once opened and must never clear `files`, `analysisResults`, or `selectedPage`.
5. **GPU compatibility fallback:** Machines with flaky WebGPU drivers must be able to toggle `?webgl` (WebGL2 fallback) directly from the editor toolbar without restarting PrintStudio Pro.

---

### Task 1: Build `wordcraft-web` WebAssembly Bundle & Configure Packaging

**Files:**
- Create: `wordcraft-web/index.html`, `wordcraft-web/wordcraft-web-*.js`, `wordcraft-web/wordcraft-web-*_bg.wasm` (copied from `C:\Users\yahel\Downloads\wordcraft-main\wordcraft-main\dist\web\`)
- Modify: `package.json` (`build.files`)

**Interfaces:**
- Produces: Static self-contained WASM bundle in `C:\Users\yahel\YARS_Smart_Printer_Pro\wordcraft-web\` with relative `./` asset URLs, ready to be served at `/wordcraft/`.

- [ ] **Step 1: Install Rust `wasm32-unknown-unknown` target and `trunk` CLI**

Run (outside sandbox for network download):
```powershell
rustup target add wasm32-unknown-unknown
cargo install trunk --locked
```
Expected: `rustup target list --installed` includes `wasm32-unknown-unknown`, and `trunk --version` prints a version string.

- [ ] **Step 2: Build `apps/wordcraft-web` in release mode**

Run:
```powershell
Push-Location 'C:\Users\yahel\Downloads\wordcraft-main\wordcraft-main\apps\wordcraft-web'
trunk build --release
Pop-Location
```
Expected: Exit code 0; `C:\Users\yahel\Downloads\wordcraft-main\wordcraft-main\dist\web\` contains `index.html`, `wordcraft-web-<hash>.js`, and `wordcraft-web-<hash>_bg.wasm`.

- [ ] **Step 3: Copy compiled static bundle into `C:\Users\yahel\YARS_Smart_Printer_Pro\wordcraft-web\`**

Copy all files from `C:\Users\yahel\Downloads\wordcraft-main\wordcraft-main\dist\web\` into `C:\Users\yahel\YARS_Smart_Printer_Pro\wordcraft-web\`. Verify `wordcraft-web/index.html` contains only relative `./` URLs (no root-absolute `/...` asset paths).

- [ ] **Step 4: Include `wordcraft-web/**/*` in `package.json` `build.files`**

Edit `package.json` to add `"wordcraft-web/**/*"` to the `build.files` array so `electron-builder` packages the editor assets into both portable and NSIS installer outputs.

---

### Task 2: Serve WordCraft WASM Assets from Local Express (`server.js`)

**Files:**
- Modify: `server.js`
- Test: `tests/wordcraft_server.test.js`

**Interfaces:**
- Consumes: `wordcraft-web/` static bundle from Task 1.
- Produces:
  - `GET /wordcraft/status` → `200` JSON `{ available: boolean }`
  - `GET /wordcraft/` → serves `index.html` with `Cache-Control: no-cache`
  - `GET /wordcraft/*.wasm` → serves with `Content-Type: application/wasm` and `Cache-Control: public, max-age=31536000, immutable`
  - `GET /wordcraft/<missing>` → `404` (never falls back to `upload_client.html`)
  - `startRemoteServer(port, uploadDir, userDataDir, onFileReceived, allowedToken, getSaleById, options)` where optional `options?.wordcraftDir` defaults to `path.join(__dirname, 'wordcraft-web')`.

- [ ] **Step 1: Write the failing tests in `tests/wordcraft_server.test.js`**

Write tests using `node:test` and `node:assert/strict` starting `startRemoteServer(0, ...)` on an ephemeral port with a temp `wordcraftDir`:
- `test('GET /wordcraft/status reports available: true when index.html exists')`
- `test('GET /wordcraft/status reports available: false when directory is missing')`
- `test('GET /wordcraft/ serves index.html with no-cache header')`
- `test('GET /wordcraft/*.wasm serves application/wasm MIME type and immutable cache')`
- `test('GET /wordcraft/missing-file.wasm returns 404 instead of upload page fallback')`
- `test('GET /ping still responds 200 ok')`

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/wordcraft_server.test.js`
Expected: FAIL (currently `/wordcraft/status` and `/wordcraft/*` fall through to `serveUploadPage` returning HTML).

- [ ] **Step 3: Implement `/wordcraft/status` and `/wordcraft` static routes in `server.js`**

In `startRemoteServer`:
1. Add optional 7th parameter `options = {}` and resolve `const wordcraftDir = options.wordcraftDir || path.join(__dirname, 'wordcraft-web');`.
2. Before the GET fallback middleware, register:
   - `app.get('/wordcraft/status', ...)` returning `{ available: fs.existsSync(path.join(wordcraftDir, 'index.html')) }`.
   - `app.use('/wordcraft', express.static(wordcraftDir, { setHeaders }))` setting `Content-Type: application/wasm` for `.wasm`, `Cache-Control: public, max-age=31536000, immutable` for `.wasm`/`.js`, and `Cache-Control: no-cache` for `.html`.
   - `app.use('/wordcraft', (req, res) => res.status(404).send('Recurso de WordCraft no encontrado.'));`
3. Add `req.path.startsWith('/wordcraft')` to the existing GET fallback guard in `server.js`.

- [ ] **Step 4: Run test suite to verify it passes**

Run: `node --test tests/wordcraft_server.test.js`
Expected: All 6 tests PASS. Also run `npm test` to confirm all existing tests still PASS.

---

### Task 3: Add Persistent Lazy-Loaded `📝 Editor Word` Tab (`WordCraftEditorTab.tsx`, `App.tsx`, `index.css`)

**Files:**
- Create: `src/components/WordCraftEditorTab.tsx`
- Modify: `src/App.tsx:97-105`, `src/App.tsx:1667-1681`, `src/App.tsx:2484-2511`
- Modify: `src/index.css` (append scoped `.editor-tab-*` styles at bottom)

**Interfaces:**
- Consumes: `http://127.0.0.1:3500/wordcraft/` and `http://127.0.0.1:3500/wordcraft/status` from Task 2.
- Produces: `WordCraftEditorTab({ isVisible, serverPort }: { isVisible: boolean; serverPort?: number }): JSX.Element` mounted persistently once `hasOpenedEditor` becomes `true`.

- [ ] **Step 1: Create `src/components/WordCraftEditorTab.tsx`**

Implement `WordCraftEditorTab` with:
- Props: `isVisible: boolean`, `serverPort?: number` (default `3500`).
- Local state: `useWebGL` (`boolean`, default `false`), `reloadKey` (`number`, default `0`), `isAvailable` (`boolean | null`, checked via `fetch('http://127.0.0.1:${serverPort}/wordcraft/status')`), `isLoaded` (`boolean`, set `true` on iframe `onLoad`).
- Outer container: `<div className="editor-tab-container" style={{ display: isVisible ? 'flex' : 'none' }}>` so the iframe stays persistently mounted and paused when hidden.
- Slim top bar (`.editor-tab-toolbar`) with:
  - Status pill (`Cargando editor...` / `WordCraft listo` / `Editor no disponible`)
  - Renderer toggle button (`⚡ WebGPU (Auto)` ↔ `🛡️ Modo Compatible (WebGL2)`) toggling `useWebGL`
  - `🔄 Recargar` button incrementing `reloadKey`
- When `isAvailable === false`: show a clear Spanish fallback message explaining that `wordcraft-web/` assets were not found and a `🔄 Reintentar` button.
- Otherwise render `<iframe key={`${reloadKey}-${useWebGL ? 'webgl' : 'auto'}`} src={`http://127.0.0.1:${serverPort}/wordcraft/${useWebGL ? '?webgl' : ''}`} title="WordCraft Editor" className="editor-tab-iframe" allow="fullscreen; clipboard-read; clipboard-write; local-fonts" allowFullScreen onLoad={() => setIsLoaded(true)} />`.

- [ ] **Step 2: Add scoped `.editor-tab-*` styles to `src/index.css`**

Append styles at the end of `src/index.css` (without modifying any existing selector) for `.editor-tab-container` (`flex: 1; min-height: 0; flex-direction: column; border-radius: 10px; overflow: hidden; border: 1px solid var(--border-color); background: var(--bg-panel);`), `.editor-tab-toolbar`, `.editor-tab-status`, `.editor-tab-actions`, `.editor-tab-btn`, `.editor-tab-iframe`, and `.app-container.light-theme` overrides so both dark and light modes have crisp contrast.

- [ ] **Step 3: Wire the `'editor'` tab and sidebar button in `src/App.tsx`**

1. Import `WordCraftEditorTab` from `./components/WordCraftEditorTab`.
2. Change `activeTab` state type to `'scan' | 'editor' | 'history'`.
3. Add `const [hasOpenedEditor, setHasOpenedEditor] = useState<boolean>(false);` and helper `openEditorTab = () => { setHasOpenedEditor(true); setActiveTab('editor'); };`.
4. Update the sidebar `📝 Editor estilo Word` button (`src/App.tsx:1672`) to call `openEditorTab()` instead of `window.electronAPI.openWordCraft()`.
5. Add the 3rd tab button in `.header-nav > .tabs` between *Escáner y Precios* and *Corte Diario y Reporte*:
   - Label: `📝 Editor Word`
   - `className={`tab-btn ${activeTab === 'editor' ? 'active' : ''}`}`
   - `onClick={openEditorTab}`
6. Update the tab render section (`src/App.tsx:2509`):
   - Render `{activeTab === 'scan' && renderScanTab()}`
   - Render `{activeTab === 'history' && renderHistoryTab()}`
   - Render `{hasOpenedEditor && <WordCraftEditorTab isVisible={activeTab === 'editor'} />}`

- [ ] **Step 4: Run TypeScript typecheck and Vite production build**

Run:
```powershell
npm run typecheck
npx vite build
```
Expected: Both exit with code 0 and zero errors.

---

### Task 4: Electron Runtime Verification & End-to-End Smoke Test

**Files:**
- Verify: `index.js`, `server.js`, `src/App.tsx`, `src/components/WordCraftEditorTab.tsx`, `wordcraft-web/`

**Interfaces:**
- Verifies full integration inside Electron 31 (`NODE_MODULE_VERSION 125`).

- [ ] **Step 1: Run full automated test suite and build checks**

Run:
```powershell
npm test
npm run typecheck
npx vite build
```
Expected: All tests pass, zero TypeScript errors, Vite bundle builds cleanly.

- [ ] **Step 2: Verify Electron live runtime & HTTP serving**

Launch PrintStudio Pro in Electron (`npx electron .` against `dist/index.html` or `npm run dev`) and verify:
1. `http://127.0.0.1:3500/wordcraft/status` returns `{ "available": true }` and `http://127.0.0.1:3500/wordcraft/` returns `200 OK`.
2. Electron starts cleanly without errors and without eagerly loading WordCraft.
3. Clicking **📝 Editor Word** (or sidebar **📝 Editor estilo Word**) opens the full WordCraft GUI inside the tab smoothly.
4. Switching between *Escáner y Precios*, *Editor Word*, and *Corte Diario* preserves both loaded print files and the open Word document with zero lag.
