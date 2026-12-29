@echo off
setlocal enabledelayedexpansion

echo ========================================================
echo   Axis Lab Pro - Build and Verify Pipeline (Windows)
echo ========================================================

echo [1/4] Installing dependencies...
call npm install
if errorlevel 1 (
  echo [FAIL] npm install failed.
  exit /b 1
)

echo [2/4] Running TypeScript typecheck...
call npm run typecheck
if errorlevel 1 (
  echo [FAIL] TypeScript typecheck failed.
  exit /b 1
)

echo [3/4] Running QA verification suite...
call npm run qa
if errorlevel 1 (
  echo [FAIL] QA suite failed.
  exit /b 1
)

echo [4/4] Building production bundle (dist/)...
call npm run build
if errorlevel 1 (
  echo [FAIL] Vite production build failed.
  exit /b 1
)

echo ========================================================
echo   [PASS] All checks and production build succeeded.
echo ========================================================
exit /b 0
