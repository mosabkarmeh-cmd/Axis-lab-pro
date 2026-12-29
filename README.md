# Axis Lab Pro

Industrial CAD/CAM laser cutting and digital fabrication workstation built with **React + TypeScript + Vite + SVG + Three.js**.

## Offline-First Architecture

- **100% Offline Capable**: All parametric generators, vector tracing, multi-sheet 2D nesting, AutoCAD R12 DXF export (`90° Miter`), pricing calculations, and Font Awesome icons (`@fortawesome/fontawesome-free`) run locally without internet access.
- **No API Keys Required**: No `GEMINI_API_KEY` or cloud backend is needed to run, build, or package Axis Lab Pro.
- **Local Persistence**: Workspace snapshots and backups are stored locally in the browser / Electron desktop environment.

## Scripts

```bash
npm install
npm run dev              # Start local dev server on port 3000
npm run typecheck        # Run TypeScript check (tsc --noEmit)
npm run qa               # Run QA verification suite
npm run test:regression  # Run regression suite
npm run build            # Cross-platform production build (dist/)
npm run release:check    # Run typecheck + qa + build
npm run clean            # Cross-platform cleanup of dist/ and server.js
```

## Windows Desktop Packaging (Electron)

Isolated desktop packaging files live in `desktop-electron/`:
- `desktop-electron/package.json`
- `desktop-electron/main.cjs` (`--max-old-space-size=4096`)
- `desktop-electron/preload.cjs`
- `desktop-electron/build-windows-exe.bat`

Run `build-and-verify.bat` on Windows to install dependencies, typecheck, run QA, and build the production bundle.
