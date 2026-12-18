import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ZEBRA_GC420T_CONFIG,
  sanitizeZebraGC420tConfig,
  zebraConfigStore,
} from '../zebraConfigService';
import { renderLabelToZplGfa } from '../zebraPrinterEngine';
import {
  formatZeroStickerPrice,
  sanitizeStickerFallbackItemCode,
} from '../../components/UnifiedBarcodeSticker';

describe('Barcode Font Size Configuration & Persistence (Default 6, Adjustable 5-14)', () => {
  it('defaults barcode font sizes to 6 and upgrades un-locked legacy v1/v2 defaults cleanly', () => {
    expect(DEFAULT_ZEBRA_GC420T_CONFIG.fontSizePx).toBe(6);
    expect(DEFAULT_ZEBRA_GC420T_CONFIG.englishFontSizePx).toBe(6);
    expect(DEFAULT_ZEBRA_GC420T_CONFIG.arabicFontSizePx).toBe(6);

    const upgraded = sanitizeZebraGC420tConfig({
      fontSizePx: 9,
      englishFontSizePx: 8.2,
      arabicFontSizePx: 7.6,
      priceFontSizePx: 9,
      distributorFontSizePx: 6.2,
      fontPresetVersion: 1,
      fontSizeLockedByUser: false,
    });
    expect(upgraded.fontSizePx).toBe(6);
    expect(upgraded.englishFontSizePx).toBe(6);
    expect(upgraded.arabicFontSizePx).toBe(6);
    expect(upgraded.priceFontSizePx).toBe(6.5);
    expect(upgraded.distributorFontSizePx).toBe(5.5);

    const lockedUserChoice = sanitizeZebraGC420tConfig({
      fontSizePx: 8,
      englishFontSizePx: 8,
      arabicFontSizePx: 8,
      priceFontSizePx: 8.5,
      fontPresetVersion: 3,
      fontSizeLockedByUser: true,
    });
    expect(lockedUserChoice.fontSizePx).toBe(8);
    expect(lockedUserChoice.englishFontSizePx).toBe(8);
    expect(lockedUserChoice.priceFontSizePx).toBe(8.5);
  });

  it('persists saved font size (6, 7, 8) permanently in zebraConfigStore and alters real ZPL output', async () => {
    const res6 = await zebraConfigStore.saveFontSettings({
      fontSizePx: 6,
      englishFontSizePx: 6,
      arabicFontSizePx: 6,
      priceFontSizePx: 6.5,
      distributorFontSizePx: 5.5,
    });
    expect(res6.fontSizePx).toBe(6);
    expect(zebraConfigStore.getSnapshot().fontSizeLockedByUser).toBe(true);

    const zpl6 = await renderLabelToZplGfa(
      {
        branchName: 'BLUE MAX',
        nameEn: 'NET CABLE CAT 6 25MTR/MG',
        barcode: '1177',
        sellingPriceText: 'QAR 79.00',
      },
      res6.config,
      1,
      true
    );

    const res8 = await zebraConfigStore.saveFontSettings({
      fontSizePx: 8,
      englishFontSizePx: 8,
      arabicFontSizePx: 8,
      priceFontSizePx: 8.5,
      distributorFontSizePx: 7.5,
    });
    expect(res8.fontSizePx).toBe(8);
    expect(zebraConfigStore.getSnapshot().fontSizePx).toBe(8);

    const zpl8 = await renderLabelToZplGfa(
      {
        branchName: 'BLUE MAX',
        nameEn: 'NET CABLE CAT 6 25MTR/MG',
        barcode: '1177',
        sellingPriceText: 'QAR 79.00',
      },
      res8.config,
      1,
      true
    );

    expect(zpl6).not.toEqual(zpl8);
    expect(zpl6).toContain('^A0N,13,11^FDNET CABLE CAT 6 25MTR/MG^FS');
    expect(zpl8).toContain('^A0N,17,15^FDNET CABLE CAT 6 25MTR/MG^FS');
  });

  it('shows Qr. 00.00 across labels when selling price is absent and never leaks SG-GLASS into the price slot', async () => {
    expect(
      sanitizeStickerFallbackItemCode('SG-GLASS', 'SG GLASS', 'SG GLASS', '14000019')
    ).toBe('');
    expect(formatZeroStickerPrice('QAR')).toBe('Qr. 00.00');
    expect(formatZeroStickerPrice('NPR')).toBe('NPR 00.00');

    const zpl = await renderLabelToZplGfa(
      {
        branchName: 'MAGIC PHONE',
        nameEn: 'SG GLASS',
        barcode: '14000019',
        itemCode: 'SG-GLASS',
        sellingPriceText: '',
        priceCode: 'I',
        currency: 'QAR',
      },
      DEFAULT_ZEBRA_GC420T_CONFIG,
      1,
      true
    );

    expect(zpl).toContain('^FDQr. 00.00^FS');
    expect(zpl).not.toContain('^FDSG-GLASS^FS');
    expect(zpl).toContain('^FDI^FS');
  });
});

