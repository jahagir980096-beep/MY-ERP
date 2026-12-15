'use strict';

/**
 * MY ERP SHOP — Electron Desktop Main Process (Month 1, Phase 1 Development Shell)
 *
 * Security & Compatibility Guarantees:
 * - contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true
 * - Preserves existing Firebase production config & Firestore database ID unchanged
 * - Preserves existing Web PWA Service Worker while clearing/bypassing SW in Desktop mode
 * - Preserves ERP global keyboard shortcuts (including F11 Cost Passcode toggle)
 * - No automatic updates or production publishing in Phase 1
 */

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } = require('electron');
const { startDesktopLocalServer } = require('./localServer.cjs');
const { createDesktopUpdater } = require('./updater.cjs');
const {
  validateOfflineZipPackage,
  installOfflineZipPackage,
  validateOfflineExePackage,
  installOfflineExePackage,
  recordOnlineInstallAttempt,
  resolveActiveDistDir,
  getInstalledUpdateState,
  markRestartCompleted,
  rollbackFromBackup,
} = require('./offlineUpdater.cjs');
const {
  testTcpPrinterConnection,
  sendRawTcpPrintJob,
} = require('./networkPrinter.cjs');

const APP_ID = 'com.myshoperp.desktop';
const APP_DISPLAY_NAME = 'MY ERP SHOP';
const FALLBACK_BUILD_NUMBER = '20261201.102';
const FALLBACK_RELEASE_DATE = '2026-12-01';
const FALLBACK_RELEASE_NOTES =
  'Complete Online, Offline ZIP, and Offline EXE update system with pre-update safety backups, integrity verification, and automatic rollback protection.';

// Lock Windows AppUserModelId permanently so %APPDATA% & taskbar identity stay stable
if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID);
}

/** @type {import('electron').BrowserWindow | null} */
let mainWindow = null;

/** @type {{ server: import('node:http').Server, url: string, port: number, close: () => Promise<void> } | null} */
let localServerHandle = null;

/** @type {string} */
let allowedAppOrigin = '';

/** @type {ReturnType<typeof createDesktopUpdater> | null} */
let desktopUpdater = null;

// Prevent multiple instances from racing on IndexedDB / local offline queue
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

/**
 * Closes the local loopback dist server safely without touching any user data.
 */
async function closeLocalServerSafely() {
  if (localServerHandle) {
    const handle = localServerHandle;
    localServerHandle = null;
    await handle.close().catch(() => {});
  }
}

/**
 * Determines whether a popup window should be allowed (e.g. Firebase Google Sign-In popup
 * or internal print preview iframe) vs opened externally in the OS browser.
 * @param {string} rawUrl
 * @returns {'allow' | 'external' | 'deny'}
 */
function classifyWindowOpenUrl(rawUrl) {
  if (!rawUrl || rawUrl === 'about:blank') {
    return 'allow';
  }
  try {
    const parsed = new URL(rawUrl);
    if (allowedAppOrigin && parsed.origin === allowedAppOrigin) {
      return 'allow';
    }
    const host = parsed.hostname.toLowerCase();
    // Allow Firebase Auth / Google Sign-In OAuth popups to complete cleanly
    if (
      parsed.protocol === 'https:' &&
      (host === 'accounts.google.com' ||
        host.endsWith('.firebaseapp.com') ||
        host.endsWith('.google.com') ||
        host === 'apis.google.com')
    ) {
      return 'allow';
    }
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return 'external';
    }
  } catch {
    return 'deny';
  }
  return 'deny';
}

/**
 * Builds a minimal desktop menu that does NOT steal F11 (used by MY SHOP ERP for
 * global Purchase Cost Passcode toggle) or other POS function keys (F2, F3, F5, F9, F10).
 */
function installDesktopApplicationMenu() {
  const isDevToolsAllowed = !app.isPackaged || process.env.MY_ERP_DEVTOOLS === '1';
  const viewSubmenu = [
    { role: 'reload', label: 'Reload Window' },
    { role: 'forceReload', label: 'Force Reload' },
    { type: 'separator' },
    { role: 'resetZoom' },
    { role: 'zoomIn' },
    { role: 'zoomOut' },
  ];
  if (isDevToolsAllowed) {
    viewSubmenu.push({ type: 'separator' }, { role: 'toggleDevTools', label: 'Developer Tools' });
  }

  const template = [
    {
      label: 'File',
      submenu: [{ role: 'quit', label: 'Exit MY ERP SHOP' }],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: viewSubmenu,
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'close' }],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Check for Updates...',
          click: () => {
            if (desktopUpdater) {
              void desktopUpdater.checkForUpdates();
            }
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('erp:open-updates-panel');
            }
          },
        },
        { type: 'separator' },
        {
          label: `Version ${app.getVersion()}`,
          enabled: false,
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function getOfflineFallbackInfo() {
  return {
    version: app.getVersion(),
    buildNumber: FALLBACK_BUILD_NUMBER,
    releaseDate: FALLBACK_RELEASE_DATE,
    releaseNotes: FALLBACK_RELEASE_NOTES,
    existingInstallPath: app.getPath('exe'),
  };
}

function broadcastOfflineProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
    mainWindow.webContents.send('erp:updater-offline-progress', payload);
  }
}

function registerIpcHandlers() {
  ipcMain.handle('erp:ping', () => ({
    ok: true,
    timestamp: new Date().toISOString(),
  }));

  ipcMain.handle('erp:get-app-info', () => {
    const userDataDir = app.getPath('userData');
    const state = getInstalledUpdateState(userDataDir, getOfflineFallbackInfo());
    return {
      appName: APP_DISPLAY_NAME,
      appId: APP_ID,
      version: state.installedVersion || app.getVersion(),
      packagedVersion: app.getVersion(),
      buildNumber: state.buildNumber,
      releaseDate: state.releaseDate,
      releaseNotes: state.releaseNotes,
      activeBundleMode: state.activeBundleMode,
      installPath: state.existingInstallPath,
      userDataPath: userDataDir,
      isPackaged: app.isPackaged,
      platform: process.platform,
      arch: process.arch,
    };
  });

  ipcMain.handle('erp:open-external', async (_event, targetUrl) => {
    if (typeof targetUrl !== 'string' || !targetUrl.trim()) {
      return { ok: false, error: 'Invalid URL' };
    }
    try {
      const parsed = new URL(targetUrl.trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return { ok: false, error: 'Only http/https URLs are permitted.' };
      }
      await shell.openExternal(parsed.toString());
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to open URL' };
    }
  });

  ipcMain.handle('erp:updater:get-status', () => {
    return desktopUpdater ? desktopUpdater.getStatus() : null;
  });

  ipcMain.handle('erp:updater:get-logs', () => {
    return desktopUpdater ? desktopUpdater.getLogs() : { logFilePath: '', entries: [] };
  });

  ipcMain.handle('erp:updater:check', async (_event, options) => {
    if (!desktopUpdater) {
      return { ok: false, error: 'Updater not initialized.' };
    }
    const safeOpts = options && typeof options === 'object' ? {
      feedUrl: typeof options.feedUrl === 'string' ? options.feedUrl : undefined,
      expectedSha512: typeof options.expectedSha512 === 'string' ? options.expectedSha512 : undefined,
      silent: Boolean(options.silent),
    } : {};
    return desktopUpdater.checkForUpdates(safeOpts);
  });

  ipcMain.handle('erp:updater:download', async () => {
    if (!desktopUpdater) {
      return { ok: false, error: 'Updater not initialized.' };
    }
    return desktopUpdater.downloadUpdate();
  });

  ipcMain.handle('erp:updater:install', async () => {
    if (!desktopUpdater) {
      return { ok: false, error: 'Updater not initialized.' };
    }
    const currentStatus = desktopUpdater.getStatus();
    if (currentStatus && currentStatus.state === 'downloaded') {
      const userDataDir = app.getPath('userData');
      const state = getInstalledUpdateState(userDataDir, getOfflineFallbackInfo());
      recordOnlineInstallAttempt(userDataDir, {
        fromVersion: state.installedVersion,
        fromBuildNumber: state.buildNumber,
        toVersion: currentStatus.availableVersion || 'latest',
        fileName: currentStatus.downloadedFile ? path.basename(currentStatus.downloadedFile) : undefined,
      });
    }
    return desktopUpdater.installAndRestart();
  });

  // --- Offline ZIP & Offline EXE Update IPC Handlers (Zero Internet Required) ---
  ipcMain.handle('erp:updater:offline-state', () => {
    const userDataDir = app.getPath('userData');
    return getInstalledUpdateState(userDataDir, getOfflineFallbackInfo());
  });

  ipcMain.handle('erp:updater:select-file', async (_event, kind) => {
    const isExe = kind === 'exe';
    const result = await dialog.showOpenDialog(mainWindow || undefined, {
      title: isExe
        ? 'Select MY ERP SHOP Offline Installer (.exe)'
        : 'Select MY ERP SHOP Offline Update Package (.zip)',
      properties: ['openFile'],
      filters: isExe
        ? [{ name: 'Windows Installer (.exe)', extensions: ['exe'] }]
        : [{ name: 'MY ERP SHOP Update Package (.zip)', extensions: ['zip'] }],
    });
    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { ok: false, canceled: true, filePath: '' };
    }
    return { ok: true, canceled: false, filePath: result.filePaths[0] };
  });

  ipcMain.handle('erp:updater:validate-zip', (_event, filePath) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      return { ok: false, error: 'Please select a .zip update file first.', checks: [], warnings: [] };
    }
    const userDataDir = app.getPath('userData');
    const state = getInstalledUpdateState(userDataDir, getOfflineFallbackInfo());
    return validateOfflineZipPackage(filePath.trim(), {
      currentVersion: state.installedVersion,
      currentBuildNumber: state.buildNumber,
    });
  });

  ipcMain.handle('erp:updater:install-zip', (_event, filePath) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      return { ok: false, rolledBack: false, error: 'Please select a valid .zip update file.' };
    }
    const userDataDir = app.getPath('userData');
    return installOfflineZipPackage(filePath.trim(), {
      appDataDir: userDataDir,
      fallbackInfo: getOfflineFallbackInfo(),
      onProgress: (progress) => broadcastOfflineProgress(progress),
    });
  });

  ipcMain.handle('erp:updater:validate-exe', (_event, filePath) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      return { ok: false, error: 'Please select a Windows .exe installer file first.', checks: [], warnings: [] };
    }
    const userDataDir = app.getPath('userData');
    const state = getInstalledUpdateState(userDataDir, getOfflineFallbackInfo());
    return validateOfflineExePackage(filePath.trim(), {
      currentVersion: state.installedVersion,
      existingInstallPath: app.getPath('exe'),
      userDataPath: userDataDir,
    });
  });

  ipcMain.handle('erp:updater:install-exe', async (_event, filePath) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      return { ok: false, launched: false, error: 'Please select a valid .exe installer file.' };
    }
    const userDataDir = app.getPath('userData');
    return installOfflineExePackage(filePath.trim(), {
      appDataDir: userDataDir,
      fallbackInfo: getOfflineFallbackInfo(),
      beforeLaunch: closeLocalServerSafely,
      onProgress: (progress) => broadcastOfflineProgress(progress),
      onLaunched: () => {
        setTimeout(() => {
          app.exit(0);
        }, 450);
      },
    });
  });

  ipcMain.handle('erp:updater:rollback', () => {
    const userDataDir = app.getPath('userData');
    return rollbackFromBackup(userDataDir, {
      fallbackInfo: getOfflineFallbackInfo(),
      reason: 'Admin initiated manual rollback to previous verified backup.',
    });
  });

  ipcMain.handle('erp:updater:restart-app', async () => {
    await closeLocalServerSafely();
    setImmediate(() => {
      app.relaunch();
      app.exit(0);
    });
    return { ok: true };
  });

  // --- Windows / OS Installed Printers, Silent Print & Raw TCP LAN/Wi-Fi Print IPC ---
  ipcMain.handle('erp:printer:list-system', async () => {
    try {
      if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.webContents) {
        return { ok: false, printers: [], error: 'Main window unavailable.' };
      }
      const rawList = await mainWindow.webContents.getPrintersAsync();
      const printers = (Array.isArray(rawList) ? rawList : []).map((p) => ({
        name: String(p.name || ''),
        displayName: String(p.displayName || p.name || ''),
        description: String(p.description || ''),
        status: typeof p.status === 'number' ? p.status : 0,
        isDefault: Boolean(p.isDefault),
      }));
      return { ok: true, printers };
    } catch (err) {
      return {
        ok: false,
        printers: [],
        error: err instanceof Error ? err.message : 'Unable to enumerate installed OS printers.',
      };
    }
  });

  ipcMain.handle('erp:printer:test-tcp', async (_event, options) => {
    const safeOpts = options && typeof options === 'object' ? options : {};
    return testTcpPrinterConnection({
      ipAddress: typeof safeOpts.ipAddress === 'string' ? safeOpts.ipAddress : '',
      port: safeOpts.port,
      timeoutMs: safeOpts.timeoutMs,
    });
  });

  ipcMain.handle('erp:printer:send-tcp', async (_event, options) => {
    const safeOpts = options && typeof options === 'object' ? options : {};
    return sendRawTcpPrintJob({
      ipAddress: typeof safeOpts.ipAddress === 'string' ? safeOpts.ipAddress : '',
      port: safeOpts.port,
      dataBase64: typeof safeOpts.dataBase64 === 'string' ? safeOpts.dataBase64 : undefined,
      dataText: typeof safeOpts.dataText === 'string' ? safeOpts.dataText : undefined,
      timeoutMs: safeOpts.timeoutMs,
    });
  });

  ipcMain.handle('erp:printer:print-silent', async (_event, options) => {
    const safeOpts = options && typeof options === 'object' ? options : {};
    const html = typeof safeOpts.html === 'string' ? safeOpts.html : '';
    const requestedPrinter = typeof safeOpts.printerName === 'string' ? safeOpts.printerName.trim() : '';
    const silent = safeOpts.silent !== false;
    const copies = Math.max(1, Math.min(50, Math.round(Number(safeOpts.copies) || 1)));

    if (!html || html.length > 4 * 1024 * 1024) {
      return { ok: false, silent, error: 'Invalid or oversized print HTML document.' };
    }

    // Verify requested printer against actual OS-installed printers before silent dispatch
    let resolvedDeviceName = '';
    if (requestedPrinter && mainWindow && !mainWindow.isDestroyed()) {
      try {
        const installed = await mainWindow.webContents.getPrintersAsync();
        const exact = installed.find(
          (p) =>
            p.name.toLowerCase() === requestedPrinter.toLowerCase() ||
            (p.displayName || '').toLowerCase() === requestedPrinter.toLowerCase()
        );
        if (exact) {
          resolvedDeviceName = exact.name;
        } else if (silent) {
          return {
            ok: false,
            silent,
            code: 'PRINTER_NOT_FOUND',
            error: `Installed printer "${requestedPrinter}" was not found on this computer. Choose an installed printer or use Print Dialog.`,
          };
        }
      } catch {
        // Proceed with OS default if printer list lookup fails
      }
    }

    let printWindow = null;
    try {
      printWindow = new BrowserWindow({
        show: false,
        width: 900,
        height: 1200,
        webPreferences: {
          javascript: false,
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          webSecurity: true,
        },
      });

      const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
      await printWindow.loadURL(dataUrl);

      const printResult = await new Promise((resolve) => {
        printWindow.webContents.print(
          {
            silent,
            printBackground: true,
            ...(resolvedDeviceName ? { deviceName: resolvedDeviceName } : {}),
            copies,
            margins: { marginType: 'none' },
          },
          (success, failureReason) => {
            resolve({
              ok: Boolean(success),
              printerName: resolvedDeviceName || 'OS Default Printer',
              silent,
              error: success ? undefined : String(failureReason || 'Print cancelled or failed.'),
            });
          }
        );
      });

      return printResult;
    } catch (err) {
      return {
        ok: false,
        silent,
        error: err instanceof Error ? err.message : 'Silent print execution failed.',
      };
    } finally {
      if (printWindow && !printWindow.isDestroyed()) {
        try {
          printWindow.close();
        } catch {
          // ignore close errors
        }
      }
    }
  });
}

async function resolveStartUrl() {
  // Optional dev server override (e.g. MY_ERP_DEV_URL=http://127.0.0.1:3000)
  const devUrlRaw = (process.env.MY_ERP_DEV_URL || '').trim();
  if (!app.isPackaged && devUrlRaw) {
    const parsed = new URL(devUrlRaw);
    if (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') {
      allowedAppOrigin = parsed.origin;
      return parsed.toString();
    }
  }

  // Serve verified offline ZIP live-update bundle if active, falling back cleanly to packaged dist/
  const userDataDir = app.getPath('userData');
  markRestartCompleted(userDataDir);
  const packagedDistDir = path.resolve(__dirname, '..', 'dist');
  const resolvedBundle = resolveActiveDistDir(userDataDir, packagedDistDir, app.getVersion());
  const installedState = getInstalledUpdateState(userDataDir, getOfflineFallbackInfo());

  localServerHandle = await startDesktopLocalServer({
    distDir: resolvedBundle.distDir,
    appVersion: installedState.installedVersion || app.getVersion(),
    buildNumber: installedState.buildNumber,
    activeBundleMode: resolvedBundle.mode,
  });
  allowedAppOrigin = new URL(localServerHandle.url).origin;
  return localServerHandle.url;
}

async function createMainWindow() {
  // Safely clear any Service Worker registrations / CacheStorage in Desktop mode
  // WITHOUT touching IndexedDB, localStorage, or Firebase Auth cookies/persistence.
  try {
    await session.defaultSession.clearStorageData({
      storages: ['serviceworkers', 'cachestorage'],
    });
  } catch (err) {
    console.warn('[MY ERP Desktop] Service Worker cleanup warning:', err);
  }

  const startUrl = await resolveStartUrl();
  const isDevToolsAllowed = !app.isPackaged || process.env.MY_ERP_DEVTOOLS === '1';

  const iconCandidates = process.platform === 'win32'
    ? [
        path.resolve(__dirname, '..', 'build', 'icon.ico'),
        path.resolve(__dirname, '..', 'build', 'icon.png'),
        path.resolve(__dirname, '..', 'dist', 'brand', 'my-erp-shop-logo.png'),
      ]
    : [
        path.resolve(__dirname, '..', 'build', 'icon.png'),
        path.resolve(__dirname, '..', 'dist', 'brand', 'my-erp-shop-logo.png'),
      ];
  const resolvedWindowIcon = iconCandidates.find((p) => {
    try {
      return fs.existsSync(p);
    } catch {
      return false;
    }
  });

  mainWindow = new BrowserWindow({
    title: `${APP_DISPLAY_NAME} — Desktop`,
    ...(resolvedWindowIcon ? { icon: resolvedWindowIcon } : {}),
    width: 1366,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0b1220',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: true,
      devTools: isDevToolsAllowed,
    },
  });

  // Security guard: control child windows / popups strictly
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const decision = classifyWindowOpenUrl(url);
    if (decision === 'allow') {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
          },
        },
      };
    }
    if (decision === 'external') {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Security guard: prevent unexpected top-level navigation away from local app origin
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      const parsed = new URL(targetUrl);
      if (allowedAppOrigin && parsed.origin === allowedAppOrigin) {
        return;
      }
      // Allow Firebase Auth redirect flows if initiated
      const host = parsed.hostname.toLowerCase();
      if (
        parsed.protocol === 'https:' &&
        (host === 'accounts.google.com' || host.endsWith('.firebaseapp.com'))
      ) {
        return;
      }
      event.preventDefault();
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        void shell.openExternal(targetUrl);
      }
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return;
    mainWindow.maximize();
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(startUrl);
}

app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.focus();
});

app.whenReady().then(async () => {
  desktopUpdater = createDesktopUpdater({
    app,
    getMainWindow: () => mainWindow,
    beforeQuitAndInstall: closeLocalServerSafely,
  });

  installDesktopApplicationMenu();
  registerIpcHandlers();

  try {
    await createMainWindow();
    desktopUpdater.startBackgroundSchedule();
  } catch (err) {
    console.error('[MY ERP Desktop] Failed to initialize window:', err);
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', async () => {
  if (desktopUpdater) {
    desktopUpdater.stopBackgroundSchedule();
  }
  await closeLocalServerSafely();
});
