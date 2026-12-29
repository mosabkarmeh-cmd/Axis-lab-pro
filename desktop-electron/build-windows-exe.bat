@echo off
setlocal enabledelayedexpansion

echo ========================================================
echo   Axis Lab Pro - Build Windows Desktop EXE (Electron)
echo ========================================================

pushd "%~dp0\.."
echo [1/3] Running web verification and production build...
call npm run release:check
if errorlevel 1 (
  echo [FAIL] Web release:check failed. Aborting EXE packaging.
  popd
  exit /b 1
)

echo [2/3] Copying dist/ into desktop-electron/dist/...
node -e "const fs=require('fs');fs.rmSync('desktop-electron/dist',{recursive:true,force:true});fs.cpSync('dist','desktop-electron/dist',{recursive:true});"
if errorlevel 1 (
  echo [FAIL] Failed to copy dist/ bundle.
  popd
  exit /b 1
)
popd

echo [3/3] Packaging Windows EXE installer and portable binary...
pushd "%~dp0"
if not exist "node_modules" (
  call npm install
  if errorlevel 1 (
    echo [FAIL] Electron dependencies install failed.
    popd
    exit /b 1
  )
)
call npm run dist:win
if errorlevel 1 (
  echo [FAIL] electron-builder failed.
  popd
  exit /b 1
)
popd

echo ========================================================
echo   [PASS] EXE output ready in desktop-electron\release\
echo ========================================================
exit /b 0
