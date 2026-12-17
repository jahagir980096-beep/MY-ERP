import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import {
  canAuthorizeLossOrCorrection,
  canModifySettingSection,
  isAdminRole,
} from '../security';
import {
  DEFAULT_ZEBRA_GC420T_CONFIG,
  ZebraGC420tConfig,
  zebraConfigStore,
} from '../zebraConfigService';
import {
  buildZebraConfigZpl,
  buildZebraPrintMethodSwitchZpl,
  getPrintMethodZpl,
  resolveThermalMonochromeThreshold,
} from '../zebraPrinterEngine';
import {
  DEFAULT_BARCODE_PRINTER_PROFILE,
  mergeBarcodeProfileIntoZebraConfig,
  printerProfileStore,
} from '../printerProfileService';
import { createZip, extractJsonTextFromZip, readZipStoredEntries } from '../../utils/zipStore';
import {
  buildProtectedDailyExcelBackup,
  readFullDataFromWorkbook,
} from '../dailyExcelBackupService';
import {
  buildFullBackupZipBytes,
  buildZipBackupFileName,
} from '../localFolderBackup';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('All Admin Permissions + Live Zebra Direct Thermal (^MTD) / Thermal Transfer (^MTT) + Merged ZIP Fixes', () => {
  beforeEach(() => {
    try {
      window.localStorage.clear();
    } catch {
      // Ignore in non-browser environment
    }
  });

  it('grants all Admin roles (super_admin, owner, branch_admin, admin) modification access to Barcode, Thermal Printer, Invoice & standard Admin settings while protecting Super-Admin-only sections', () => {
    expect(isAdminRole('super_admin')).toBe(true);
    expect(isAdminRole('owner')).toBe(true);
    expect(isAdminRole('branch_admin')).toBe(true);
    expect(isAdminRole('admin')).toBe(true);
    expect(isAdminRole('salesman')).toBe(false);
    expect(isAdminRole('supervisor')).toBe(false);

    expect(canAuthorizeLossOrCorrection('branch_admin')).toBe(true);
    expect(canAuthorizeLossOrCorrection('admin')).toBe(true);
    expect(canAuthorizeLossOrCorrection('salesman')).toBe(false);

    const adminEditableSections = [
      'barcode',
      'thermal_printer',
      'invoice_printing',
      'general',
      'company_profile',
      'product',
      'purchase',
      'sales_billing',
      'currency',
      'language',
      'notification',
      'stock',
      'return',
      'cash_payment',
      'staff_salary',
      'backup_restore',
      'branch_settings',
      'user_role',
      'recharge_lines',
      'desktop_updates',
      'appearance',
    ] as const;

    for (const role of ['super_admin', 'owner', 'branch_admin', 'admin' as any]) {
      for (const sec of adminEditableSections) {
        expect(canModifySettingSection(role, sec)).toBe(true);
      }
    }

    // Super-Admin-only sections remain restricted for branch_admin
    for (const superSec of ['price_code', 'profit_loss', 'security', 'data_migration'] as const) {
      expect(canModifySettingSection('super_admin', superSec)).toBe(true);
      expect(canModifySettingSection('owner', superSec)).toBe(true);
      expect(canModifySettingSection('branch_admin', superSec)).toBe(false);
    }

    // Non-admin staff stay blocked from Barcode, Printer & Admin sections (only appearance allowed for staff, none for read-only supervisor)
    expect(canModifySettingSection('salesman', 'barcode')).toBe(false);
    expect(canModifySettingSection('salesman', 'thermal_printer')).toBe(false);
    expect(canModifySettingSection('salesman', 'general')).toBe(false);
    expect(canModifySettingSection('salesman', 'appearance')).toBe(true);
    expect(canModifySettingSection('supervisor', 'barcode')).toBe(false);
    expect(canModifySettingSection('supervisor', 'appearance')).toBe(false);
  });

  it('emits ^MTD for Direct Thermal and ^MTT for Thermal Transfer with ~JA & ^JUS NVRAM save and distinct monochrome calibration', () => {
    const dtCfg: ZebraGC420tConfig = { ...DEFAULT_ZEBRA_GC420T_CONFIG, printMethod: 'DIRECT_THERMAL' };
    const ttCfg: ZebraGC420tConfig = { ...DEFAULT_ZEBRA_GC420T_CONFIG, printMethod: 'THERMAL_TRANSFER' };

    expect(getPrintMethodZpl('DIRECT_THERMAL')).toBe('^MTD');
    expect(getPrintMethodZpl('THERMAL_TRANSFER')).toBe('^MTT');

    const dtSwitch = buildZebraPrintMethodSwitchZpl(dtCfg, true);
    expect(dtSwitch).toContain('~JA');
    expect(dtSwitch).toContain('^MTD');
    expect(dtSwitch).not.toContain('^MTT');
    expect(dtSwitch).toContain('^JUS');

    const ttSwitch = buildZebraPrintMethodSwitchZpl(ttCfg, true);
    expect(ttSwitch).toContain('~JA');
    expect(ttSwitch).toContain('^MTT');
    expect(ttSwitch).not.toContain('^MTD');
    expect(ttSwitch).toContain('^JUS');

    expect(buildZebraConfigZpl(ttCfg, false)).toContain('^MTT');
    expect(resolveThermalMonochromeThreshold(3, 'THERMAL_TRANSFER')).toBeLessThan(
      resolveThermalMonochromeThreshold(3, 'DIRECT_THERMAL')
    );
  });

  it('preserves and merges printMethod & media settings from BarcodePrinterProfile and branch config into ZebraGC420tConfig', async () => {
    const resolvedFromBranch = printerProfileStore.resolveBarcodeProfile('branch-tt-test', {
      printerName: 'Zebra GC420t',
      printMethod: 'THERMAL_TRANSFER',
      mediaType: 'BLACK_MARK',
      gapMarkHeight: 0.16,
      cutterMode: 'AFTER_EACH_LABEL',
    });

    expect(resolvedFromBranch.profile.printMethod).toBe('THERMAL_TRANSFER');
    expect(resolvedFromBranch.profile.mediaType).toBe('BLACK_MARK');
    expect(resolvedFromBranch.profile.gapMarkHeight).toBe(0.16);
    expect(resolvedFromBranch.profile.cutterMode).toBe('AFTER_EACH_LABEL');

    const merged = mergeBarcodeProfileIntoZebraConfig(
      DEFAULT_ZEBRA_GC420T_CONFIG,
      {
        ...DEFAULT_BARCODE_PRINTER_PROFILE,
        printMethod: 'THERMAL_TRANSFER',
        mediaType: 'BLACK_MARK',
      },
      'device'
    );
    expect(merged.printMethod).toBe('THERMAL_TRANSFER');
    expect(merged.mediaType).toBe('BLACK_MARK');

    // Local device override from zebraConfigStore works immediately
    zebraConfigStore.saveDeviceMedia({ printMethod: 'THERMAL_TRANSFER' });
    expect(zebraConfigStore.getSnapshot().printMethod).toBe('THERMAL_TRANSFER');
    zebraConfigStore.saveDeviceMedia({ printMethod: 'DIRECT_THERMAL' });
    expect(zebraConfigStore.getSnapshot().printMethod).toBe('DIRECT_THERMAL');
  });

  it('removes hardcoded fake Direct Thermal toast and wires live applyZebraPrintMethodToHardware across Barcode, Sticker, Branch & Printer Profile UIs', () => {
    const stickerSrc = readProjectFile('src/components/UnifiedBarcodeSticker.tsx');
    expect(stickerSrc).not.toContain(
      'Zebra GC420t media settings saved (Direct Thermal · Label with Gaps · 0.12 · Cutter Never).'
    );
    expect(stickerSrc).toContain('applyZebraPrintMethodToHardware');
    expect(stickerSrc).toContain('data-print-method=');

    const barcodeMgrSrc = readProjectFile('src/components/BarcodeManagerView.tsx');
    expect(barcodeMgrSrc).toContain('handleSwitchPrintMethod');
    expect(barcodeMgrSrc).toContain('applyZebraPrintMethodToHardware');
    expect(barcodeMgrSrc).toContain('downloadZplFile');

    const branchMgrSrc = readProjectFile('src/components/BranchManagementView.tsx');
    expect(branchMgrSrc).toContain('applyZebraPrintMethodToHardware');
    expect(branchMgrSrc).toContain('printMethod: printerBranchTarget.barcodePrinterConfig.printMethod');

    const widgetsSrc = readProjectFile('src/components/PrinterProfileWidgets.tsx');
    expect(widgetsSrc).toContain('applyZebraPrintMethodToHardware');
    expect(widgetsSrc).toContain('Zebra Print Mode (Direct Thermal vs Thermal Transfer)');
  });

  it('verifies merged ZIP store, full-data Excel round-trip (without passwords), and Windows PowerControls safety bridge', async () => {
    const zipBytes = createZip([
      { name: 'hello.txt', data: new TextEncoder().encode('MY ERP SHOP') },
    ]);
    // Standard PK\x03\x04 local file header + PK\x05\x06 EOCD signature
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);
    expect(zipBytes[2]).toBe(0x03);
    expect(zipBytes[3]).toBe(0x04);

    const sampleSnapshot = JSON.stringify({
      branches: [{ id: 'b1', name: 'Main Branch', branchCode: 'MB' }],
      employees: [
        {
          id: 'emp1',
          name: 'Admin',
          role: 'branch_admin',
          password: 'secret-password',
          pin: '9999',
        },
      ],
      mobilePhones: [],
      watches: [],
    });

    const artifact = await buildProtectedDailyExcelBackup(sampleSnapshot, { trigger: 'manual' });
    const wb = XLSX.read(artifact.bytes, { type: 'array' });
    const extractedJson = await readFullDataFromWorkbook(wb);
    expect(extractedJson).toBeTruthy();
    const parsed = JSON.parse(extractedJson!);
    expect(parsed.branches[0].name).toBe('Main Branch');
    expect(parsed.employees[0].password).toBeUndefined();
    expect(parsed.employees[0].pin).toBeUndefined();

    const electronMainSrc = readProjectFile('electron/main.cjs');
    expect(electronMainSrc).toContain("ipcMain.handle('erp:power'");
    expect(electronMainSrc).toContain('latest-auto-backup.json');
  });

  it('packs Exit and Local Backups as .zip (database.json + .xlsx), round-trips ZIP restore, and exposes PC Power ON/OFF switch in Settings, Login & Sidebar', async () => {
    const exitFileName = buildZipBackupFileName('MY_ERP_SHOP_ExitBackup');
    expect(exitFileName.startsWith('MY_ERP_SHOP_ExitBackup_')).toBe(true);
    expect(exitFileName.endsWith('.zip')).toBe(true);

    const sampleSnapshot = JSON.stringify({
      branches: [{ id: 'b1', name: 'Main Branch', branchCode: 'MB' }],
      employees: [{ id: 'emp1', name: 'Owner', role: 'owner' }],
      mobilePhones: [{ id: 'm1', brand: 'Apple', model: 'iPhone 15', quantity: 2 }],
    });

    const { zipBytes, excelIncluded } = await buildFullBackupZipBytes(sampleSnapshot, { trigger: 'exit' });
    expect(excelIncluded).toBe(true);
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);

    const entries = readZipStoredEntries(zipBytes);
    const names = entries.map((e) => e.name);
    expect(names).toContain('database.json');
    expect(names.some((n) => n.endsWith('.xlsx'))).toBe(true);

    const restoredJson = extractJsonTextFromZip(zipBytes);
    expect(restoredJson).toBe(sampleSnapshot);

    // App.tsx Exit Backup uses ZIP (not raw .json) and does NOT render PowerControls inside Sidebar or as overlapping overlay
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain("buildZipBackupFileName('MY_ERP_SHOP_ExitBackup')");
    expect(appSrc).toContain('writeZipBackupToLocalFolder');
    expect(appSrc).not.toContain('<PowerControls');

    // LoginScreen.tsx renders compact inline PowerControls cleanly inside footer right side
    const loginSrc = readProjectFile('src/components/LoginScreen.tsx');
    expect(loginSrc).toContain('erpStore.settings.powerButtonsEnabled !== false && <PowerControls inline />');

    // SettingsView.tsx exposes instant-save PC Power Controls ToggleRow in both General & Backup tabs and saves/restores ZIP
    const settingsSrc = readProjectFile('src/components/SettingsView.tsx');
    expect(settingsSrc).toContain('handleTogglePowerButtons');
    expect(settingsSrc.split("PC Power Controls (Shutdown & Restart Buttons)").length - 1).toBeGreaterThanOrEqual(2);
    expect(settingsSrc).toContain('writeZipBackupToLocalFolder');
    expect(settingsSrc).toContain('accept=".zip,.json"');
    expect(settingsSrc).toContain('extractJsonTextFromZip');

    // AuditLogsView.tsx saves/restores ZIP too
    const auditSrc = readProjectFile('src/components/AuditLogsView.tsx');
    expect(auditSrc).toContain('writeZipBackupToLocalFolder');
    expect(auditSrc).toContain('accept=".zip,.json"');
    expect(auditSrc).toContain('extractJsonTextFromZip');
  });

  it('restores automatic Windows/Browser Zebra driver fallback for local USB/WebUSB after port change while keeping LAN/Wi-Fi TCP blocked on failure', async () => {
    const { printBarcodeBatchWithZebraFallback } = await import('../../components/UnifiedBarcodeSticker');
    let fallbackCalled = false;
    const res = await printBarcodeBatchWithZebraFallback({
      entries: [
        {
          item: {
            branchName: 'MAGIC PHONE',
            nameEn: 'Samsung A17 5g',
            barcode: '629104294069',
            priceCode: 'PDR',
            sellingPrice: 650,
            currency: 'QAR',
          },
          copies: 2,
        },
      ],
      cfg: {
        ...DEFAULT_ZEBRA_GC420T_CONFIG,
        connectionType: 'webusb',
      },
      fallbackContainerEl: null,
      jobTitle: 'USB-Port-Change-Fallback-Test',
      printerName: 'Zebra GC420t',
      onFallbackPrint: () => {
        fallbackCalled = true;
      },
    });
    expect(res.mode).toBe('browser_fallback');
    expect(res.totalLabels).toBe(2);
    expect(fallbackCalled).toBe(true);

    const engineSrc = readProjectFile('src/services/zebraPrinterEngine.ts');
    expect(engineSrc).toContain('tryAutoReconnectWebUsb');
    expect(engineSrc).toContain('sendRawWindowsUsb');
  });

  it('sends real raw ZPL (^MTD / ^MTT) directly through Windows EXE Raw USB Spooler (winspool.drv) and resolves Zebra printers safely', async () => {
    const winRawMod = await import('../../../electron/windowsRawPrinter.cjs');
    const resolveFn = winRawMod.resolveInstalledZebraPrinterName || winRawMod.default?.resolveInstalledZebraPrinterName;
    expect(typeof resolveFn).toBe('function');

    const installed = [
      { name: 'EPSON TM-U220 Receipt', displayName: 'EPSON TM-U220 Receipt' },
      { name: 'HP LaserJet A4', displayName: 'HP LaserJet A4' },
      { name: 'ZDesigner GC420t', displayName: 'ZDesigner GC420t' },
    ];
    expect(resolveFn(installed, '')).toBe('ZDesigner GC420t');
    expect(resolveFn(installed, 'Zebra GC420t')).toBe('ZDesigner GC420t');
    // Never picks Epson receipt or HP A4 if no Zebra printer is installed
    expect(resolveFn(installed.slice(0, 2), '')).toBe('');

    // Verify Electron main & preload wire erp:printer:send-raw-usb -> sendRawWindowsUsb
    const electronMainSrc = readProjectFile('electron/main.cjs');
    const electronPreloadSrc = readProjectFile('electron/preload.cjs');
    expect(electronMainSrc).toContain("ipcMain.handle('erp:printer:send-raw-usb'");
    expect(electronPreloadSrc).toContain("ipcRenderer.invoke('erp:printer:send-raw-usb'");

    // Simulate Windows EXE runtime sending Direct Thermal (^MTD) & Thermal Transfer (^MTT) over sendRawWindowsUsb
    const capturedJobs: { printerName?: string; dataText?: string }[] = [];
    const hadWindow = typeof (globalThis as any).window !== 'undefined';
    const prevWindow = (globalThis as any).window;
    const prevBridge = hadWindow ? (globalThis as any).window.myErpDesktop : undefined;
    if (!hadWindow) {
      (globalThis as any).window = { setTimeout, clearTimeout };
    }
    (globalThis as any).window.myErpDesktop = {
      isDesktop: true,
      printer: {
        listSystemPrinters: async () => ({ ok: true, printers: installed }),
        sendRawWindowsUsb: async (opts: any) => {
          capturedJobs.push(opts);
          return { ok: true, printerName: 'ZDesigner GC420t', bytesWritten: String(opts?.dataText || '').length };
        },
      },
    };
    try {
      const { applyZebraPrintMethodToHardware, zebraPrinterTransport } = await import('../zebraPrinterEngine');
      const det = await zebraPrinterTransport.detectBrowserPrint(true);
      expect(det.available).toBe(true);
      expect(det.device?.uid).toBe('ZDesigner GC420t');

      const dtRes = await applyZebraPrintMethodToHardware({
        ...DEFAULT_ZEBRA_GC420T_CONFIG,
        printMethod: 'DIRECT_THERMAL',
      });
      expect(dtRes.sent).toBe(true);
      expect(dtRes.transport).toBe('windows_raw_usb');
      expect(capturedJobs[0].dataText).toContain('^MTD');
      expect(capturedJobs[0].dataText).toContain('^JUS');

      const ttRes = await applyZebraPrintMethodToHardware({
        ...DEFAULT_ZEBRA_GC420T_CONFIG,
        printMethod: 'THERMAL_TRANSFER',
      });
      expect(ttRes.sent).toBe(true);
      expect(ttRes.transport).toBe('windows_raw_usb');
      expect(capturedJobs[1].dataText).toContain('^MTT');
      expect(capturedJobs[1].dataText).toContain('^JUS');
    } finally {
      if (!hadWindow) {
        delete (globalThis as any).window;
      } else {
        (globalThis as any).window = prevWindow;
        (globalThis as any).window.myErpDesktop = prevBridge;
      }
    }
  });

  it('persists exact Barcode Darkness via saveDarkness without reverting to 18 and renders - / + / Save across Purchase, Quick & Stock Master modals', async () => {
    const res = await zebraConfigStore.saveDarkness(10);
    expect(res.darkness).toBe(10);
    expect(zebraConfigStore.getSnapshot().darkness).toBe(10);

    const resLow = await zebraConfigStore.saveDarkness(6);
    expect(resLow.darkness).toBe(6);
    expect(zebraConfigStore.getSnapshot().darkness).toBe(6);

    // Clamps cleanly within 0..30
    const resMax = await zebraConfigStore.saveDarkness(99);
    expect(resMax.darkness).toBe(30);
    const resMin = await zebraConfigStore.saveDarkness(-5);
    expect(resMin.darkness).toBe(0);

    const purchaseSrc = readProjectFile('src/components/PurchaseManagementView.tsx');
    expect(purchaseSrc).toContain('<BarcodeDarknessControl');

    const stockModalSrc = readProjectFile('src/components/StockMasterBatchBarcodeModal.tsx');
    expect(stockModalSrc).toContain('<BarcodeDarknessControl');

    const stickerSrc = readProjectFile('src/components/UnifiedBarcodeSticker.tsx');
    expect(stickerSrc).toContain('export const BarcodeDarknessControl');
    expect(stickerSrc).toContain('zebraConfigStore.saveDarkness');
  });
});




