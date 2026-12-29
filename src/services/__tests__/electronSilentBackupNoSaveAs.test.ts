import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isElectronDesktopRuntime,
  writeBackupToLocalFolder,
  writeZipBackupToLocalFolder,
} from '../localFolderBackup';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

const sampleSnapshot = JSON.stringify({
  branches: [{ id: 'b1', name: 'Main Branch', branchCode: 'MB' }],
  employees: [{ id: 'emp1', name: 'Owner', role: 'owner' }],
  mobilePhones: [{ id: 'm1', brand: 'Apple', model: 'iPhone 15', quantity: 2 }],
});

describe('Electron silent backup — zero Save As popup on both old & new EXEs', () => {
  const originalWindow = (globalThis as Record<string, unknown>).window;
  const originalDocument = (globalThis as Record<string, unknown>).document;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = originalWindow;
    }
    if (originalDocument === undefined) {
      delete (globalThis as Record<string, unknown>).document;
    } else {
      (globalThis as Record<string, unknown>).document = originalDocument;
    }
    vi.restoreAllMocks();
  });

  it('returns false for isElectronDesktopRuntime in regular web browsers', () => {
    (globalThis as Record<string, unknown>).window = {};
    expect(isElectronDesktopRuntime()).toBe(false);
  });

  it('saves silently via saveDailyExcel + autoBackup.save on OLDER Electron EXEs without saveBackupFile IPC and NEVER triggers blob download', async () => {
    const saveDailyExcel = vi.fn().mockResolvedValue({
      ok: true,
      diskPath: 'D:\\Backups\\MY_ERP_BACKUPS\\ERP_BACKUP_2026-12-29.xlsx',
    });
    const autoBackupSave = vi.fn().mockResolvedValue({
      ok: true,
      fileName: 'MY_ERP_SHOP_ExitBackup_2026-12-29.json',
    });
    const clickSpy = vi.fn();

    (globalThis as Record<string, unknown>).window = {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      myErpDesktop: {
        isDesktop: true,
        autoBackup: { save: autoBackupSave },
        excelBackup: { saveDailyExcel },
      },
    };
    (globalThis as Record<string, unknown>).document = {
      createElement: vi.fn(() => ({ href: '', download: '', style: {}, click: clickSpy })),
      body: { appendChild: vi.fn(), removeChild: vi.fn() },
    };

    expect(isElectronDesktopRuntime()).toBe(true);

    const zipRes = await writeZipBackupToLocalFolder(sampleSnapshot, {
      allowDownloadFallback: true,
      fileName: 'MY_ERP_SHOP_ExitBackup_2026-12-29_11-12-49.zip',
      trigger: 'exit',
    });
    expect(zipRes.ok).toBe(true);
    expect(zipRes.mode).toBe('electron-disk');
    expect(saveDailyExcel).toHaveBeenCalledTimes(1);
    expect(autoBackupSave).toHaveBeenCalledTimes(1);
    expect(clickSpy).not.toHaveBeenCalled();

    const jsonRes = await writeBackupToLocalFolder(sampleSnapshot, {
      allowDownloadFallback: true,
      fileName: 'MY_ERP_SHOP_Backup_2026-12-29_11-12-49.json',
    });
    expect(jsonRes.ok).toBe(true);
    expect(jsonRes.mode).toBe('electron-disk');
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('saves full .zip atomically via saveBackupFile on newer Electron EXEs without triggering blob download', async () => {
    const saveBackupFile = vi.fn().mockResolvedValue({
      ok: true,
      fileName: 'MY_ERP_SHOP_ExitBackup_2026-12-29_11-12-49.zip',
      folderPath: 'D:\\Backups\\MY_ERP_BACKUPS',
    });
    const clickSpy = vi.fn();

    (globalThis as Record<string, unknown>).window = {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      myErpDesktop: {
        isDesktop: true,
        excelBackup: { saveBackupFile },
      },
    };
    (globalThis as Record<string, unknown>).document = {
      createElement: vi.fn(() => ({ href: '', download: '', style: {}, click: clickSpy })),
      body: { appendChild: vi.fn(), removeChild: vi.fn() },
    };

    const res = await writeZipBackupToLocalFolder(sampleSnapshot, {
      allowDownloadFallback: false,
      fileName: 'MY_ERP_SHOP_ExitBackup_2026-12-29_11-12-49.zip',
      trigger: 'exit',
    });
    expect(res.ok).toBe(true);
    expect(res.mode).toBe('electron-disk');
    expect(saveBackupFile).toHaveBeenCalledTimes(1);
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('enforces isElectronDesktopRuntime guards across App, Settings, AuditLogs, DailyExcelBackupPanel, and Electron will-download', () => {
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('const isElectronDesktop = isElectronDesktopRuntime();');
    expect(appSrc).toContain('allowDownloadFallback: !isElectronDesktop');

    const settingsSrc = readProjectFile('src/components/SettingsView.tsx');
    expect(settingsSrc).toContain('allowDownloadFallback: !isElectronDesktopRuntime()');

    const auditSrc = readProjectFile('src/components/AuditLogsView.tsx');
    expect(auditSrc).toContain('allowDownloadFallback: !isElectronDesktopRuntime()');

    const panelSrc = readProjectFile('src/components/DailyExcelBackupPanel.tsx');
    expect(panelSrc).toContain('if (isElectronDesktopRuntime())');

    const mainSrc = readProjectFile('electron/main.cjs');
    expect(mainSrc).toContain("session.defaultSession.on('will-download'");
    expect(mainSrc).toContain('item.setSavePath(targetPath)');
  });
});
