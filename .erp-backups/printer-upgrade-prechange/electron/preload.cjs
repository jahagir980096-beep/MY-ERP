'use strict';

/**
 * MY ERP SHOP — Secure Electron Preload Bridge
 *
 * Runs with contextIsolation: true, nodeIntegration: false, sandbox: true.
 * Exposes ONLY a frozen, minimal, allowlisted IPC bridge on window.myErpDesktop —
 * never exposes Node.js, fs, child_process, or raw ipcRenderer.
 */

const { contextBridge, ipcRenderer } = require('electron');

const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['https:', 'http:']);

const updaterBridge = Object.freeze({
  getStatus: () => ipcRenderer.invoke('erp:updater:get-status'),
  getLogs: () => ipcRenderer.invoke('erp:updater:get-logs'),
  checkForUpdates: (options) => {
    const safeOpts =
      options && typeof options === 'object'
        ? {
            feedUrl: typeof options.feedUrl === 'string' ? options.feedUrl : undefined,
            expectedSha512:
              typeof options.expectedSha512 === 'string' ? options.expectedSha512 : undefined,
            silent: Boolean(options.silent),
          }
        : undefined;
    return ipcRenderer.invoke('erp:updater:check', safeOpts);
  },
  downloadUpdate: () => ipcRenderer.invoke('erp:updater:download'),
  installAndRestart: () => ipcRenderer.invoke('erp:updater:install'),
  getOfflineState: () => ipcRenderer.invoke('erp:updater:offline-state'),
  selectUpdateFile: (kind) =>
    ipcRenderer.invoke('erp:updater:select-file', kind === 'exe' ? 'exe' : 'zip'),
  validateOfflineZip: (filePath) =>
    ipcRenderer.invoke('erp:updater:validate-zip', typeof filePath === 'string' ? filePath : ''),
  installOfflineZip: (filePath) =>
    ipcRenderer.invoke('erp:updater:install-zip', typeof filePath === 'string' ? filePath : ''),
  validateOfflineExe: (filePath) =>
    ipcRenderer.invoke('erp:updater:validate-exe', typeof filePath === 'string' ? filePath : ''),
  installOfflineExe: (filePath) =>
    ipcRenderer.invoke('erp:updater:install-exe', typeof filePath === 'string' ? filePath : ''),
  rollbackLastUpdate: () => ipcRenderer.invoke('erp:updater:rollback'),
  restartApp: () => ipcRenderer.invoke('erp:updater:restart-app'),
  onOfflineProgress: (callback) => {
    if (typeof callback !== 'function') {
      return () => {};
    }
    const listener = (_event, payload) => {
      try {
        callback(payload);
      } catch {
        // Ignore renderer callback errors
      }
    };
    ipcRenderer.on('erp:updater-offline-progress', listener);
    return () => {
      ipcRenderer.removeListener('erp:updater-offline-progress', listener);
    };
  },
  onStatusChange: (callback) => {
    if (typeof callback !== 'function') {
      return () => {};
    }
    const listener = (_event, payload) => {
      try {
        callback(payload);
      } catch {
        // Ignore renderer callback errors so preload stays healthy
      }
    };
    ipcRenderer.on('erp:updater-event', listener);
    return () => {
      ipcRenderer.removeListener('erp:updater-event', listener);
    };
  },
  onOpenUpdatesPanel: (callback) => {
    if (typeof callback !== 'function') {
      return () => {};
    }
    const listener = () => {
      try {
        callback();
      } catch {
        // Ignore renderer callback errors
      }
    };
    ipcRenderer.on('erp:open-updates-panel', listener);
    return () => {
      ipcRenderer.removeListener('erp:open-updates-panel', listener);
    };
  },
});

const desktopBridge = Object.freeze({
  isDesktop: true,
  phase: 'production-autoupdate',
  platform: process.platform,
  arch: process.arch,
  versions: Object.freeze({
    electron: process.versions.electron || '',
    chrome: process.versions.chrome || '',
    node: process.versions.node || '',
  }),

  /**
   * Health check to confirm IPC communication with Electron Main Process.
   * @returns {Promise<{ ok: boolean, timestamp: string }>}
   */
  ping: () => ipcRenderer.invoke('erp:ping'),

  /**
   * Returns safe desktop runtime metadata (app version, appId, packaging status).
   * @returns {Promise<{ appName: string, appId: string, version: string, isPackaged: boolean, platform: string, arch: string }>}
   */
  getAppInfo: () => ipcRenderer.invoke('erp:get-app-info'),

  /**
   * Opens an http/https URL safely in the user's default Windows browser.
   * @param {string} targetUrl
   * @returns {Promise<{ ok: boolean, error?: string }>}
   */
  openExternalUrl: (targetUrl) => {
    if (typeof targetUrl !== 'string' || !targetUrl.trim()) {
      return Promise.resolve({ ok: false, error: 'Invalid URL' });
    }
    try {
      const parsed = new URL(targetUrl.trim());
      if (!ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol)) {
        return Promise.resolve({ ok: false, error: 'Blocked protocol' });
      }
      return ipcRenderer.invoke('erp:open-external', parsed.toString());
    } catch {
      return Promise.resolve({ ok: false, error: 'Malformed URL' });
    }
  },

  /**
   * Allowlisted Auto-Update bridge for branch computers.
   */
  updater: updaterBridge,
});

contextBridge.exposeInMainWorld('myErpDesktop', desktopBridge);
