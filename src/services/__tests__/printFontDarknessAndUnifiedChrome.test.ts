import { describe, expect, it, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  PRINT_FONT_LABELS,
  PRINT_FONT_OPTIONS,
  PRINT_FONT_STACKS,
  PRINT_GOOGLE_FONTS_LINK_HTML,
  UI_FONT_OPTIONS,
  UI_FONT_STACKS,
  buildUnifiedPrintCss,
  getPrintDarknessLevel,
  getPrintFontName,
  getPrintFontStack,
  getUiFontName,
  setPrintDarknessLevel,
  setPrintFontName,
  setUiFontName,
} from '../unifiedPrintStyleService';
import {
  DEFAULT_GLOBAL_RECEIPT_PRINT_ADJUSTMENT,
  receiptPrintAdjustmentStore,
} from '../receiptPrintAdjustmentService';
import { computeBarcodeDarknessVisuals } from '../../components/UnifiedBarcodeSticker';

const readSrc = (relPath: string): string =>
  readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('MY ERP SHOP — Bill Font, Print Darkness, Barcode Darkness & Unified Print Chrome', () => {
  beforeEach(() => {
    setPrintFontName('Verdana');
    setPrintDarknessLevel(3);
    setUiFontName('Plus Jakarta Sans');
    receiptPrintAdjustmentStore.saveLocalAdjustment(
      { ...DEFAULT_GLOBAL_RECEIPT_PRINT_ADJUSTMENT },
      { id: 'admin-1', name: 'Admin', role: 'super_admin', username: 'admin' } as any
    );
  });

  it('supports real dynamic bill font switching across all 8 distinct web-font-backed options and live UI font switching', () => {
    expect(PRINT_FONT_OPTIONS.length).toBeGreaterThanOrEqual(8);
    expect(PRINT_GOOGLE_FONTS_LINK_HTML).toContain('fonts.googleapis.com');

    const seenStacks = new Set<string>();
    for (const fontName of PRINT_FONT_OPTIONS) {
      setPrintFontName(fontName);
      expect(getPrintFontName()).toBe(fontName);
      const stack = getPrintFontStack();
      expect(stack).toBe(PRINT_FONT_STACKS[fontName]);
      expect(PRINT_FONT_LABELS[fontName]).toBeTruthy();
      seenStacks.add(stack);

      const css = buildUnifiedPrintCss(3, fontName);
      expect(css).toContain(PRINT_FONT_STACKS[fontName]);
      expect(css).toContain('[data-erp-print-surface="true"]');
      expect(css).toContain('@media print');
    }
    expect(seenStacks.size).toBe(PRINT_FONT_OPTIONS.length);

    // Changing global receipt adjustment font syncs unified print font immediately
    receiptPrintAdjustmentStore.saveLocalAdjustment(
      { ...DEFAULT_GLOBAL_RECEIPT_PRINT_ADJUSTMENT, fontFamily: 'Georgia' },
      { id: 'admin-1', name: 'Admin', role: 'super_admin', username: 'admin' } as any
    );
    expect(getPrintFontName()).toBe('Georgia');

    // UI interface font switcher updates & persists distinct stacks
    for (const uiFont of UI_FONT_OPTIONS) {
      setUiFontName(uiFont);
      expect(getUiFontName()).toBe(uiFont);
      expect(UI_FONT_STACKS[uiFont]).toBeTruthy();
    }
  });

  it('exposes direct Row 1 Font controls, injects web fonts into all print iframes, and preserves Settings font controls', () => {
    // 1. Direct Row 1 Font dropdown on InvoiceModal and UnifiedPrintModalChrome
    expect(readSrc('src/components/InvoiceModal.tsx')).toContain('data-erp-direct-font-select="true"');
    expect(readSrc('src/components/UnifiedPrintModalChrome.tsx')).toContain('data-erp-direct-font-select="true"');

    // 2. Web fonts loaded in index.html & injected into every iframe print/preview builder
    const indexHtml = readSrc('index.html');
    expect(indexHtml).toContain('Open+Sans');
    expect(indexHtml).toContain('Merriweather');
    expect(indexHtml).toContain('Montserrat');
    expect(indexHtml).toContain('Poppins');
    expect(indexHtml).toContain('Oswald');

    for (const iframeFile of [
      'src/utils/directPrint.ts',
      'src/components/CashClosingPrintModal.tsx',
      'src/components/PaymentVoucherPrintModal.tsx',
      'src/components/WarrantyDiaryPrintModal.tsx',
      'src/components/OfficialCashVoucherModal.tsx',
    ]) {
      expect(readSrc(iframeFile), `${iframeFile} must inject PRINT_GOOGLE_FONTS_LINK_HTML`).toContain(
        'PRINT_GOOGLE_FONTS_LINK_HTML'
      );
    }

    // 3. OfficialCashVoucherModal subscribes to live font/darkness changes
    expect(readSrc('src/components/OfficialCashVoucherModal.tsx')).toContain('subscribeUnifiedPrintStyle');

    // 4. SettingsView provides live Bill Font and Interface Font controls, and index.css never overrides explicit sm/md font-size
    const settingsSrc = readSrc('src/components/SettingsView.tsx');
    expect(settingsSrc).toContain('data-erp-settings-bill-font="true"');
    expect(settingsSrc).toContain('data-erp-settings-ui-font="true"');

    const indexCss = readSrc('src/index.css');
    expect(indexCss).toContain('var(--erp-ui-font');
    expect(indexCss).not.toContain('html:not([data-font-size="lg"])');
  });

  it('generates distinct visual & print CSS for all 5 Bill Print Darkness levels while protecting Zebra stickers & A4 headers', () => {
    const cssByLevel = ([1, 2, 3, 4, 5] as const).map((lvl) => {
      setPrintDarknessLevel(lvl);
      expect(getPrintDarknessLevel()).toBe(lvl);
      return buildUnifiedPrintCss(lvl, 'Verdana');
    });

    // Every darkness level produces genuinely different CSS rules
    expect(new Set(cssByLevel).size).toBe(5);
    // Light level softens ink; darkest level applies thermal stroke / heavy weight
    expect(cssByLevel[0]).toContain('opacity: 0.72');
    expect(cssByLevel[4]).toContain('-webkit-text-stroke');
    // Barcode stickers and white table headers remain protected
    expect(cssByLevel[4]).toContain(':not(.barcode-sticker)');
  });

  it('computes distinct visual intensity values across the full 0–30 Barcode Darkness range', () => {
    const veryLight = computeBarcodeDarknessVisuals(2, 1);
    const medium = computeBarcodeDarknessVisuals(15, 3);
    const maxDark = computeBarcodeDarknessVisuals(30, 5);

    expect(veryLight.opacity).toBeLessThan(medium.opacity);
    expect(medium.opacity).toBeLessThanOrEqual(maxDark.opacity);
    expect(veryLight.contrast).toBeLessThan(maxDark.contrast);
    expect(maxDark.strokePx).toBeGreaterThan(veryLight.strokePx);
    expect(veryLight.label).toBe('Very Light');
    expect(maxDark.label).toBe('Max Thermal Black');
  });

  it('forwards darkness and printDensity in barcode modals and applies UnifiedPrintModalChrome across all print modals', () => {
    const barcodeStickerSrc = readSrc('src/components/UnifiedBarcodeSticker.tsx');
    expect(barcodeStickerSrc).toContain('computeBarcodeDarknessVisuals');
    expect(barcodeStickerSrc).toContain('darkness');
    expect(barcodeStickerSrc).toContain('printDensity');

    const batchBarcodeSrc = readSrc('src/components/StockMasterBatchBarcodeModal.tsx');
    expect(batchBarcodeSrc).toContain('computeBarcodeDarknessVisuals');
    expect(batchBarcodeSrc).toContain('darkness');
    expect(batchBarcodeSrc).toContain('UnifiedPrintModalChrome');

    const modalFiles = [
      'src/components/CashClosingPrintModal.tsx',
      'src/components/PaymentVoucherPrintModal.tsx',
      'src/components/RechargePrintModal.tsx',
      'src/components/ShopMoneyExcessPrintModal.tsx',
      'src/components/OfficialCashVoucherModal.tsx',
      'src/components/WarrantyDiaryPrintModal.tsx',
      'src/components/RepairServiceView.tsx',
      'src/components/UnifiedBarcodeSticker.tsx',
      'src/components/StockMasterBatchBarcodeModal.tsx',
      'src/components/PurchaseManagementView.tsx',
      'src/components/DriverCollectionView.tsx',
      'src/components/StatementOfAccountView.tsx',
      'src/components/PartiesView.tsx',
      'src/components/StaffHrView.tsx',
      'src/components/StockCheckingView.tsx',
    ];

    for (const file of modalFiles) {
      const src = readSrc(file);
      expect(src, `${file} should use UnifiedPrintModalChrome`).toContain(
        'UnifiedPrintModalChrome'
      );
    }

    const reportAndAdminFiles = [
      'src/components/admin/DesktopAdminPortalView.tsx',
      'src/components/admin/MobileAdminPortalView.tsx',
      'src/components/ReportsView.tsx',
      'src/components/FinancialsView.tsx',
    ];

    for (const file of reportAndAdminFiles) {
      const src = readSrc(file);
      expect(src, `${file} should render PrinterProfileIndicatorBar`).toContain(
        'PrinterProfileIndicatorBar'
      );
    }

    // UnifiedPrintModalChrome itself must render InvoiceModal's PrinterProfileIndicatorBar & GlobalReceiptPrintAdjustmentControl
    const chromeSrc = readSrc('src/components/UnifiedPrintModalChrome.tsx');
    expect(chromeSrc).toContain('PrinterProfileIndicatorBar');
    expect(chromeSrc).toContain('GlobalReceiptPrintAdjustmentControl');
  });
});

