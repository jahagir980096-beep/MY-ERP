/**
 * Ambient TypeScript definitions for the MY ERP SHOP Electron Desktop preload bridge.
 */
import type {
  OfflineExeValidationResult,
  OfflineInstallProgress,
  OfflineUpdaterStateSnapshot,
  OfflineZipValidationResult,
} from '../src/config/appVersion';

export type DesktopUpdaterState =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'installing'
  | 'error';

export interface DesktopUpdaterStatus {
  state: DesktopUpdaterState;
  currentVersion: string;
  availableVersion: string;
  releaseDate: string;
  releaseNotes: string;
  feedUrl: string;
  progressPercent: number;
  bytesPerSecond: number;
  transferredBytes: number;
  totalBytes: number;
  lastCheckedAt: string;
  downloadedFile: string;
  verifiedSha512: string;
  signatureVerified: boolean;
  isPackaged: boolean;
  updaterReady: boolean;
  errorMessage: string;
  logFilePath?: string;
}

export interface DesktopUpdaterLogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface DesktopUpdaterLogsResult {
  logFilePath: string;
  entries: DesktopUpdaterLogEntry[];
}

export interface DesktopUpdaterActionResult {
  ok: boolean;
  error?: string;
  devMode?: boolean;
  offline?: boolean;
  message?: string;
  status?: DesktopUpdaterStatus;
}

export interface DesktopUpdaterApi {
  getStatus: () => Promise<DesktopUpdaterStatus | null>;
  getLogs?: () => Promise<DesktopUpdaterLogsResult>;
  checkForUpdates: (options?: {
    feedUrl?: string;
    expectedSha512?: string;
    silent?: boolean;
  }) => Promise<DesktopUpdaterActionResult>;
  downloadUpdate: () => Promise<DesktopUpdaterActionResult>;
  installAndRestart: () => Promise<DesktopUpdaterActionResult>;
  getOfflineState?: () => Promise<OfflineUpdaterStateSnapshot>;
  selectUpdateFile?: (kind: 'zip' | 'exe') => Promise<{ ok: boolean; canceled?: boolean; filePath: string }>;
  validateOfflineZip?: (filePath: string) => Promise<OfflineZipValidationResult>;
  installOfflineZip?: (filePath: string) => Promise<{
    ok: boolean;
    rolledBack?: boolean;
    version?: string;
    buildNumber?: string;
    backupPath?: string;
    restartRequired?: boolean;
    error?: string;
    validation?: OfflineZipValidationResult;
    state?: OfflineUpdaterStateSnapshot;
  }>;
  validateOfflineExe?: (filePath: string) => Promise<OfflineExeValidationResult>;
  installOfflineExe?: (filePath: string) => Promise<{
    ok: boolean;
    launched?: boolean;
    backupPath?: string;
    error?: string;
    validation?: OfflineExeValidationResult;
    state?: OfflineUpdaterStateSnapshot;
  }>;
  rollbackLastUpdate?: () => Promise<{
    ok: boolean;
    restoredVersion?: string;
    restoredBuildNumber?: string;
    backupPath?: string;
    error?: string;
    state?: OfflineUpdaterStateSnapshot;
  }>;
  restartApp?: () => Promise<{ ok: boolean }>;
  onOfflineProgress?: (callback: (progress: OfflineInstallProgress) => void) => () => void;
  onStatusChange: (callback: (status: DesktopUpdaterStatus) => void) => () => void;
  onOpenUpdatesPanel: (callback: () => void) => () => void;
}

export interface MyErpDesktopAppInfo {
  appName: string;
  appId: string;
  version: string;
  packagedVersion?: string;
  buildNumber?: string;
  releaseDate?: string;
  releaseNotes?: string;
  activeBundleMode?: 'live-update' | 'packaged';
  installPath?: string;
  userDataPath?: string;
  isPackaged: boolean;
  platform: string;
  arch: string;
}

export interface MyErpDesktopBridge {
  readonly isDesktop: true;
  readonly phase: 'month1-phase1' | 'production-autoupdate';
  readonly platform: string;
  readonly arch: string;
  readonly versions: {
    readonly electron: string;
    readonly chrome: string;
    readonly node: string;
  };
  ping: () => Promise<{ ok: boolean; timestamp: string }>;
  getAppInfo: () => Promise<MyErpDesktopAppInfo>;
  openExternalUrl: (targetUrl: string) => Promise<{ ok: boolean; error?: string }>;
  readonly updater?: DesktopUpdaterApi;
}

declare global {
  interface Window {
    myErpDesktop?: MyErpDesktopBridge;
  }
}
