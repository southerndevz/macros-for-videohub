import { app, BrowserWindow, Menu, shell, type MenuItemConstructorOptions } from 'electron';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import * as path from 'node:path';
import { startWebServer } from '../server/web-server.js';

// Fixed so saved hubs and macros (browser storage) stay put between launches.
const PORT = 39390;

let win: BrowserWindow | null = null;
let server: Server | null = null;

async function startServer(): Promise<string> {
  const options = {
    root: path.join(__dirname, '..', 'public'),
    host: '127.0.0.1',
    discovery: true,
    // A user's pack wins over one placed next to the program.
    imagePackDirs: [
      path.join(app.getPath('userData'), 'image-pack'),
      path.join(path.dirname(app.getPath('exe')), 'image-pack'),
    ],
  };
  try {
    server = await startWebServer({ ...options, port: PORT });
  } catch {
    server = await startWebServer({ ...options, port: 0 });
  }
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
}

const APP_NAME = 'Macros for Videohub';

// The About card lives in the page; the menu just asks the page to show it.
function showAbout(): void {
  const target = win ?? BrowserWindow.getAllWindows()[0];
  void target?.webContents.executeJavaScript("window.dispatchEvent(new Event('mfv:about'))");
}

function buildMenu(): Menu {
  const view: MenuItemConstructorOptions = {
    label: 'View',
    submenu: [
      {
        label: 'Full Screen Button View',
        accelerator: 'CmdOrCtrl+F',
        click: () => {
          const target = win ?? BrowserWindow.getAllWindows()[0];
          target?.setFullScreen(!target.isFullScreen());
        },
      },
    ],
  };
  if (process.platform === 'darwin') {
    // macOS: About sits in the app menu; Edit is needed for copy and paste.
    return Menu.buildFromTemplate([
      {
        label: APP_NAME,
        submenu: [
          { label: `About ${APP_NAME}`, click: showAbout },
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      { role: 'editMenu' },
      view,
      { role: 'windowMenu' },
    ]);
  }
  return Menu.buildFromTemplate([view, { label: 'Help', submenu: [{ label: `About ${APP_NAME}`, click: showAbout }] }]);
}

function createWindow(url: string) {
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 360,
    minHeight: 500,
    backgroundColor: '#1e1e1e',
    title: APP_NAME,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true },
  });

  // Links (About card) open in the default browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//.test(target)) void shell.openExternal(target);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, target) => {
    if (!target.startsWith(url)) event.preventDefault();
  });

  void win.loadURL(url);
  win.on('closed', () => (win = null));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });

  Menu.setApplicationMenu(buildMenu());

  app.whenReady().then(async () => {
    const url = await startServer();
    createWindow(url);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow(url);
    });
  });

  app.on('window-all-closed', () => {
    server?.close();
    app.quit();
  });
}
