'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, shell } = require('electron');

process.env.HOST = '127.0.0.1';
process.env.PORT = '4173';
process.env.NODE_ENV = 'production';
process.env.DATA_DIR = path.join(app.getPath('userData'), 'data');
fs.mkdirSync(process.env.DATA_DIR, { recursive: true, mode: 0o700 });

require('./server.js');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'مَدار',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  mainWindow.loadURL('http://127.0.0.1:4173');
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});
