const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, dialog, session } = require('electron');
const { loadEnv, preview } = require('vite');

let previewServer;
let mainWindow;
const portableDirectory =
  process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(process.execPath);
const dataRoot = app.isPackaged
  ? path.join(portableDirectory, 'NT2-Spreken-Simulator-Data')
  : app.getPath('userData');

if (app.isPackaged) {
  fs.mkdirSync(dataRoot, { recursive: true });
  app.setPath('userData', dataRoot);
}

async function startApp() {
  const appRoot = app.getAppPath();
  if (app.isPackaged) {
    process.env.NT2_APP_ROOT = appRoot;
    process.env.NT2_ENV_DIR = portableDirectory;
    process.env.NT2_DATA_DIR = path.join(dataRoot, 'server', 'data');
    process.env.NT2_RECORDINGS_DIR = path.join(dataRoot, 'server', 'recordings');
    process.env.NT2_OPDRACHTEN_FILE = path.join(dataRoot, 'src', 'data', 'opdrachten.json');
  }

  const { nt2BackendPlugin } = require(path.join(process.resourcesPath, 'backend.cjs'));
  const env = loadEnv('production', portableDirectory, '');
  previewServer = await preview({
    configFile: false,
    root: appRoot,
    plugins: [nt2BackendPlugin(env.GEMINI_API_KEY)],
    preview: {
      host: '127.0.0.1',
      port: 4173,
      strictPort: false,
    },
    clearScreen: false,
  });

  const address = previewServer.httpServer.address();
  if (!address || typeof address === 'string') {
    throw new Error('De lokale webserver is niet gestart.');
  }

  const appUrl = `http://127.0.0.1:${address.port}`;
  const appOrigin = new URL(appUrl).origin;
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    let requestingOrigin = '';
    try {
      requestingOrigin = new URL(details.requestingUrl).origin;
    } catch {
      callback(false);
      return;
    }
    callback(permission === 'media' && requestingOrigin === appOrigin);
  });
  session.defaultSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin) =>
    permission === 'media' && requestingOrigin === appOrigin
  );

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 900,
    minHeight: 650,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  await mainWindow.loadURL(appUrl);
}

app.whenReady().then(startApp).catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  dialog.showErrorBox('NT2 Spreken Simulator kon niet starten', message);
  app.quit();
});

app.on('before-quit', () => {
  if (previewServer) {
    void previewServer.close();
  }
});

app.on('window-all-closed', () => {
  app.quit();
});
