const { app, BrowserWindow, shell } = require('electron');
const path = require('path');
const fs = require('fs');

app.commandLine.appendSwitch('js-flags', '--max-old-space-size=4096');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

function resolveWindowIconPath() {
  const candidates = [
    path.join(__dirname, 'dist', 'favicon.ico'),
    path.join(__dirname, '..', 'dist', 'favicon.ico'),
    path.join(__dirname, '..', 'public', 'favicon.ico'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

function createMainWindow() {
  const iconPath = resolveWindowIconPath();
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#070A0F',
    title: 'Axis Lab Pro',
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  win.setMenuBarVisibility(false);

  const localDist = path.join(__dirname, 'dist', 'index.html');
  const rootDist = path.join(__dirname, '..', 'dist', 'index.html');
  const entryHtml = fs.existsSync(localDist) ? localDist : rootDist;
  win.loadFile(entryHtml);

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
