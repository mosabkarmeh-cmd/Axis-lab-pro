@echo off
setlocal enabledelayedexpansion

echo ========================================================
echo   Axis Lab Pro - Build and Verify Pipeline (Windows)
echo ========================================================

echo [1/5] Installing dependencies...
call npm install
if errorlevel 1 (
  echo [FAIL] npm install failed.
  exit /b 1
)

echo [2/5] Running TypeScript typecheck...
call npm run typecheck
if errorlevel 1 (
  echo [FAIL] TypeScript typecheck failed.
  exit /b 1
)

echo [3/5] Running QA verification suite...
call npm run qa
if errorlevel 1 (
  echo [FAIL] QA suite failed.
  exit /b 1
)

echo [4/5] Running regression test suite...
call npm run test:regression
if errorlevel 1 (
  echo [FAIL] Regression test suite failed.
  exit /b 1
)

echo [5/5] Building production bundle (dist/)...
call npm run build
if errorlevel 1 (
  echo [FAIL] Vite production build failed.
  exit /b 1
)

echo ========================================================
echo   [PASS] All checks and production build succeeded.
echo ========================================================
exit /b 0
