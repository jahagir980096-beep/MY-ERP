import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  __resetAppUpdateServiceForTests,
  checkForAppUpdates,
  performOneClickDirectUpdate,
  registerActiveBillingGuard,
} from '../appUpdateService';

const ROOT = path.resolve(__dirname, '..', '..', '..');

describe('1-Click Direct Update & Auto-Restart + Login Header Update Control', () => {
  beforeEach(() => {
    __resetAppUpdateServiceForTests();
  });

  afterEach(() => {
    if (typeof globalThis !== 'undefined' && (globalThis as any).window) {
      delete (globalThis as any).window.myErpDesktop;
      if ((globalThis as any).window === globalThis) {
        delete (globalThis as any).window;
      }
    }
    vi.restoreAllMocks();
  });

  it('downloads, SHA-256 verifies, installs Online ZIP, and immediately auto-restarts Desktop app in 1 click', async () => {
    const sha256Hex = 'b'.repeat(64);
    const downloadOnlineZipMock = vi.fn(async () => ({
      ok: true,
      version: '9.9.9',
      buildNumber: '20261223.9999',
      restartRequired: true,
      status: {
        state: 'downloaded' as const,
        availableVersion: '9.9.9',
        updatePackageKind: 'zip' as const,
        sha256Verified: true,
        progressPercent: 100,
      },
    }));
    const installAndRestartMock = vi.fn(async () => ({
      ok: true,
      restartedForZip: true,
      status: { state: 'installing' as const, availableVersion: '9.9.9' },
    }));
    const restartAppMock = vi.fn(async () => ({ ok: true }));

    if (typeof (globalThis as any).window === 'undefined') {
      (globalThis as any).window = globalThis;
    }
    (globalThis as any).window.myErpDesktop = {
      isDesktop: true,
      getAppInfo: vi.fn(async () => ({
        version: '1.10.1',
        buildNumber: '20261223.1101',
        isPackaged: true,
      })),
      updater: {
        getStatus: vi.fn(async () => ({ ok: true, isPackaged: true, currentVersion: '1.10.1' })),
        getOfflineState: vi.fn(async () => null),
        checkForUpdates: vi.fn(async () => ({
          ok: true,
          status: { state: 'available', availableVersion: '9.9.9', currentVersion: '1.10.1' },
        })),
        downloadOnlineZip: downloadOnlineZipMock,
        installAndRestart: installAndRestartMock,
        restartApp: restartAppMock,
        onStatus: () => () => {},
        onStatusChange: () => () => {},
        onOfflineProgress: () => () => {},
      },
    };

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('release-manifest.json')) {
        return new Response(
          JSON.stringify({
            version: '9.9.9',
            buildNumber: '20261223.9999',
            releaseDate: '2026-12-23',
            releaseNotes: 'Direct 1-click update test',
            zipFileName: 'MY-ERP-SHOP-Update-v9.9.9-build-20261223.9999.zip',
            zipDownloadUrl:
              'https://github.com/jahagir980096-beep/MY-ERP/releases/latest/download/MY-ERP-SHOP-Update-v9.9.9-build-20261223.9999.zip',
            zipSha256: sha256Hex,
            zipSizeBytes: 2500000,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;

    await checkForAppUpdates({ force: true, fetchImpl: mockFetch });
    const res = await performOneClickDirectUpdate({ forceCheck: false });

    expect(res.ok).toBe(true);
    expect(res.action).toBe('downloaded-and-restarting');
    expect(res.version).toBe('9.9.9');
    expect(downloadOnlineZipMock).toHaveBeenCalledTimes(1);
    expect(installAndRestartMock).toHaveBeenCalledTimes(1);
  });

  it('never interrupts active POS billing during 1-click update & restart', async () => {
    const unreg = registerActiveBillingGuard(() => true);
    try {
      const res = await performOneClickDirectUpdate({ forceCheck: false });
      expect(res.ok).toBe(false);
      expect(res.action).toBe('blocked-billing');
      expect(res.blockedByActiveBilling).toBe(true);
    } finally {
      unreg();
    }
  });

  it('renders non-intrusive top-right Update button on LoginScreen and wires 1-click Update & Restart in Banner & Panel', () => {
    const loginSrc = fs.readFileSync(path.join(ROOT, 'src/components/LoginScreen.tsx'), 'utf8');
    const bannerSrc = fs.readFileSync(path.join(ROOT, 'src/components/DesktopUpdateBanner.tsx'), 'utf8');
    const panelSrc = fs.readFileSync(path.join(ROOT, 'src/components/DesktopUpdatesPanel.tsx'), 'utf8');

    expect(loginSrc).toContain('login-header-update-btn');
    expect(loginSrc).toContain('login-header-update-popover');
    expect(loginSrc).toContain('performOneClickDirectUpdate');

    expect(bannerSrc).toContain('performOneClickDirectUpdate');
    expect(bannerSrc).toContain('autoDownload: true');
    expect(bannerSrc).toContain('isReadyToRestart');
    expect(loginSrc).toContain('autoDownload: true');
    expect(loginSrc).toContain('isReadyToRestart');
    expect(panelSrc).toContain('performOneClickDirectUpdate');
  });

  it('automatically downloads newer verified Online ZIP once on Desktop startup check without auto-restarting', async () => {
    const sha256Hex = 'c'.repeat(64);
    const downloadOnlineZipMock = vi.fn(async () => ({
      ok: true,
      version: '9.9.10',
      buildNumber: '20261226.9910',
      restartRequired: true,
    }));
    const installAndRestartMock = vi.fn(async () => ({ ok: true }));

    if (typeof (globalThis as any).window === 'undefined') {
      (globalThis as any).window = globalThis;
    }
    (globalThis as any).window.myErpDesktop = {
      isDesktop: true,
      getAppInfo: vi.fn(async () => ({
        version: '1.10.11',
        buildNumber: '20261226.11011',
        isPackaged: true,
      })),
      updater: {
        getStatus: vi.fn(async () => ({ ok: true, isPackaged: true, currentVersion: '1.10.11' })),
        getOfflineState: vi.fn(async () => null),
        checkForUpdates: vi.fn(async () => ({
          ok: true,
          status: { state: 'available', availableVersion: '9.9.10', currentVersion: '1.10.11' },
        })),
        downloadOnlineZip: downloadOnlineZipMock,
        installAndRestart: installAndRestartMock,
        restartApp: vi.fn(async () => ({ ok: true })),
        onStatus: () => () => {},
        onStatusChange: () => () => {},
        onOfflineProgress: () => () => {},
      },
    };

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('release-manifest.json')) {
        return new Response(
          JSON.stringify({
            version: '9.9.10',
            buildNumber: '20261226.9910',
            releaseDate: '2026-12-26',
            releaseNotes: 'Auto-download on open test',
            zipFileName: 'MY-ERP-SHOP-Update-v9.9.10-build-20261226.9910.zip',
            zipDownloadUrl:
              'https://github.com/jahagir980096-beep/MY-ERP/releases/latest/download/MY-ERP-SHOP-Update-v9.9.10-build-20261226.9910.zip',
            zipSha256: sha256Hex,
            zipSizeBytes: 2100000,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;

    await checkForAppUpdates({ silent: true, autoDownload: true, fetchImpl: mockFetch });
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 20));
    const snapAfterSecondCheck = await checkForAppUpdates({
      silent: true,
      autoDownload: true,
      fetchImpl: mockFetch,
    });
    await new Promise((r) => setTimeout(r, 20));

    expect(downloadOnlineZipMock).toHaveBeenCalledTimes(1);
    expect(installAndRestartMock).not.toHaveBeenCalled();
    expect(snapAfterSecondCheck.phase).toBe('downloaded');
    expect(snapAfterSecondCheck.restartRequired).toBe(true);
  });

  it('never triggers automatic file downloads in Web browser mode', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('release-manifest.json')) {
        return new Response(
          JSON.stringify({
            version: '9.9.11',
            buildNumber: '20261226.9911',
            releaseDate: '2026-12-26',
            releaseNotes: 'Web no auto-download test',
            zipFileName: 'MY-ERP-SHOP-Update-v9.9.11-build-20261226.9911.zip',
            zipDownloadUrl:
              'https://github.com/jahagir980096-beep/MY-ERP/releases/latest/download/MY-ERP-SHOP-Update-v9.9.11-build-20261226.9911.zip',
            zipSha256: 'd'.repeat(64),
            zipSizeBytes: 2100000,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;

    const snap = await checkForAppUpdates({ silent: true, autoDownload: true, fetchImpl: mockFetch });
    expect(snap.phase).toBe('available');
    expect(snap.restartRequired).toBe(false);
  });

  it('prefers full Windows NSIS EXE auto-update over Online ZIP on packaged Desktop when both are available', async () => {
    const sha256Hex = 'e'.repeat(64);
    const sha512Base64 = 'A'.repeat(86) + '==';
    const downloadOnlineZipMock = vi.fn(async () => ({ ok: true }));
    const downloadUpdateMock = vi.fn(async () => ({
      ok: true,
      status: {
        state: 'downloaded' as const,
        availableVersion: '9.9.12',
        updatePackageKind: 'exe' as const,
        sha512Verified: true,
        verifiedSha512: sha512Base64,
        progressPercent: 100,
      },
    }));
    const installAndRestartMock = vi.fn(async () => ({
      ok: true,
      status: { state: 'installing' as const, availableVersion: '9.9.12' },
    }));

    if (typeof (globalThis as any).window === 'undefined') {
      (globalThis as any).window = globalThis;
    }
    (globalThis as any).window.myErpDesktop = {
      isDesktop: true,
      getAppInfo: vi.fn(async () => ({
        version: '1.10.20',
        buildNumber: '20261229.11020',
        isPackaged: true,
      })),
      updater: {
        getStatus: vi.fn(async () => ({ ok: true, isPackaged: true, currentVersion: '1.10.20' })),
        getOfflineState: vi.fn(async () => null),
        checkForUpdates: vi.fn(async () => ({
          ok: true,
          status: {
            state: 'available',
            availableVersion: '9.9.12',
            currentVersion: '1.10.20',
            updatePackageKind: 'exe',
          },
        })),
        downloadUpdate: downloadUpdateMock,
        downloadOnlineZip: downloadOnlineZipMock,
        installAndRestart: installAndRestartMock,
        restartApp: vi.fn(async () => ({ ok: true })),
        onStatus: () => () => {},
        onStatusChange: () => () => {},
        onOfflineProgress: () => () => {},
      },
    };

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('release-manifest.json')) {
        return new Response(
          JSON.stringify({
            version: '9.9.12',
            buildNumber: '20261229.9912',
            releaseDate: '2026-12-29',
            releaseNotes: 'Full silent EXE update test',
            exeFileName: 'MY-ERP-SHOP-Setup-9.9.12-x64.exe',
            exeSha512: sha512Base64,
            zipFileName: 'MY-ERP-SHOP-Update-v9.9.12-build-20261229.9912.zip',
            zipDownloadUrl:
              'https://github.com/jahagir980096-beep/MY-ERP/releases/latest/download/MY-ERP-SHOP-Update-v9.9.12-build-20261229.9912.zip',
            zipSha256: sha256Hex,
            zipSizeBytes: 2400000,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('latest.yml')) {
        return new Response(
          `version: 9.9.12\npath: MY-ERP-SHOP-Setup-9.9.12-x64.exe\nsha512: ${sha512Base64}\nreleaseDate: '2026-12-29T00:00:00.000Z'\n`,
          { status: 200, headers: { 'Content-Type': 'text/yaml' } }
        );
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;

    await checkForAppUpdates({ force: true, fetchImpl: mockFetch });
    const res = await performOneClickDirectUpdate({ forceCheck: false });

    expect(res.ok).toBe(true);
    expect(res.action).toBe('downloaded-and-restarting');
    expect(downloadUpdateMock).toHaveBeenCalledTimes(1);
    expect(downloadOnlineZipMock).not.toHaveBeenCalled();
    expect(installAndRestartMock).toHaveBeenCalledTimes(1);
  });

  it('uses main-process full silent EXE updater on packaged Desktop even when renderer only sees GitHub API .exe metadata (no sha512)', async () => {
    const sha256Hex = 'f'.repeat(64);
    const sha512Base64 = 'B'.repeat(86) + '==';
    const downloadOnlineZipMock = vi.fn(async () => ({ ok: true }));
    const downloadUpdateMock = vi.fn(async () => ({
      ok: true,
      status: {
        state: 'downloaded' as const,
        availableVersion: '9.9.13',
        updatePackageKind: 'exe' as const,
        sha512Verified: true,
        verifiedSha512: sha512Base64,
        progressPercent: 100,
      },
    }));
    const checkForUpdatesMock = vi.fn(async () => ({
      ok: true,
      status: {
        state: 'available' as const,
        availableVersion: '9.9.13',
        currentVersion: '1.10.20',
        updatePackageKind: 'exe' as const,
        // Intentionally omit isPackaged to guard against partial IPC status resets
      },
    }));
    const installAndRestartMock = vi.fn(async () => ({
      ok: true,
      status: { state: 'installing' as const, availableVersion: '9.9.13' },
    }));

    if (typeof (globalThis as any).window === 'undefined') {
      (globalThis as any).window = globalThis;
    }
    (globalThis as any).window.myErpDesktop = {
      isDesktop: true,
      getAppInfo: vi.fn(async () => ({
        version: '1.10.20',
        buildNumber: '20261229.11020',
        isPackaged: true,
      })),
      updater: {
        getStatus: vi.fn(async () => ({ ok: true, isPackaged: true, currentVersion: '1.10.20' })),
        getOfflineState: vi.fn(async () => null),
        checkForUpdates: checkForUpdatesMock,
        downloadUpdate: downloadUpdateMock,
        downloadOnlineZip: downloadOnlineZipMock,
        installAndRestart: installAndRestartMock,
        restartApp: vi.fn(async () => ({ ok: true })),
        onStatus: () => () => {},
        onStatusChange: () => () => {},
        onOfflineProgress: () => () => {},
      },
    };

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('api.github.com')) {
        return new Response(
          JSON.stringify({
            tag_name: 'v9.9.13',
            body: 'GitHub API release without inline sha512',
            published_at: '2026-12-29T00:00:00.000Z',
            assets: [
              {
                name: 'MY-ERP-SHOP-Setup-9.9.13-x64.exe',
                browser_download_url: 'https://github.com/jahagir980096-beep/MY-ERP/releases/download/v9.9.13/MY-ERP-SHOP-Setup-9.9.13-x64.exe',
                size: 98000000,
              },
              {
                name: 'MY-ERP-SHOP-Update-v9.9.13-build-20261229.9913.zip',
                browser_download_url: 'https://github.com/jahagir980096-beep/MY-ERP/releases/download/v9.9.13/MY-ERP-SHOP-Update-v9.9.13-build-20261229.9913.zip',
                size: 2300000,
                digest: `sha256:${sha256Hex}`,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;

    await checkForAppUpdates({ force: true, fetchImpl: mockFetch });
    const res = await performOneClickDirectUpdate({ forceCheck: false });

    expect(res.ok).toBe(true);
    expect(res.action).toBe('downloaded-and-restarting');
    expect(checkForUpdatesMock).toHaveBeenCalledTimes(1);
    expect(downloadUpdateMock).toHaveBeenCalledTimes(1);
    expect(downloadOnlineZipMock).not.toHaveBeenCalled();
    expect(installAndRestartMock).toHaveBeenCalledTimes(1);
  });
});


