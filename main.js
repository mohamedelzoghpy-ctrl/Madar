'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, shell } = require('electron');

process.env.HOST = '127.0.0.1';
process.env.PORT = '0';
process.env.NODE_ENV = 'production';
process.env.DATA_DIR = path.join(app.getPath('userData'), 'data');
fs.mkdirSync(process.env.DATA_DIR, { recursive: true, mode: 0o700 });

const localServer = require('./server.js');
let mainWindow = null;

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'مَدار',
    icon: path.join(__dirname, 'build', process.platform === 'darwin' ? 'icon.icns' : 'icon.ico'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  const appUrl = `http://127.0.0.1:${port}`;
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== appUrl) event.preventDefault();
  });
  mainWindow.loadURL(appUrl);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const target = new URL(url);
      if (['http:', 'https:'].includes(target.protocol)) shell.openExternal(target.href);
    } catch {}
    return { action: 'deny' };
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app
  .whenReady()
  .then(async () => {
    if (!localServer.listening)
      await new Promise((resolve, reject) => {
        localServer.once('listening', resolve);
        localServer.once('error', reject);
      });
    const address = localServer.address();
    if (!address || typeof address === 'string')
      throw new Error('Unable to determine local server port');
    createWindow(address.port);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow(address.port);
    });
  })
  .catch((error) => {
    console.error('Unable to start Madar:', error);
    app.quit();
  });

app.on('before-quit', () => {
  if (localServer.listening) localServer.close();
});

app.on('window-all-closed', () => {
  app.quit();
});
