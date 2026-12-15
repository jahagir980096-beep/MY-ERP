const UNIFIED_PRINT_DARKNESS_KEY = 'my_shop_erp_unified_print_darkness_v1';
const STYLE_TAG_ID = 'erp-unified-print-style';

export type PrintDarknessLevel = 1 | 2 | 3 | 4 | 5;

export const UNIFIED_PRINT_FONT_FAMILY = 'Verdana, Tahoma, Arial, sans-serif';

/**
 * Single Source of Truth for ALL printable documents across MY ERP SHOP.
 * Changing any token here automatically updates Sales Invoice, Purchase Invoice,
 * Sales/Purchase Return, Cash Closing, ATM Closing/Receive, Payment Voucher,
 * Expense Receipt, Service Job Sheet, Handover Slip, Recharge, Warranty Diary,
 * Driver Collection, Party Statements & Reports.
 */
export const UNIFIED_PRINT_THEME = {
  fontFamily: UNIFIED_PRINT_FONT_FAMILY,
  arabicFontFamily: "'Noto Sans Arabic', 'Tahoma', 'Arial', sans-serif",
  accentColor: '#781239',
  accentLightBg: '#fdf2f6',
  accentSubtext: '#5c1a36',
  textPrimary: '#0f172a',
  textMuted: '#475569',
  borderColor: '#cbd5e1',
  borderStrong: '#781239',
  thermalInk: '#000000',
  tableHeaderBg: '#781239',
  tableHeaderText: '#ffffff',
  tableStripeBg: '#f8fafc',
} as const;

export const DARKNESS_PRESETS: Record<
  PrintDarknessLevel,
  {
    label: string;
    fontWeight: number;
    color: string;
    contrast: number;
    strokePx: number;
  }
> = {
  1: { label: '1 - Light', fontWeight: 400, color: '#333333', contrast: 0.95, strokePx: 0 },
  2: { label: '2 - Normal', fontWeight: 500, color: '#1a1a1a', contrast: 1.05, strokePx: 0 },
  3: { label: '3 - Dark', fontWeight: 600, color: '#000000', contrast: 1.18, strokePx: 0 },
  4: { label: '4 - Extra Dark', fontWeight: 700, color: '#000000', contrast: 1.32, strokePx: 0.15 },
  5: { label: '5 - Max Thermal Black', fontWeight: 800, color: '#000000', contrast: 1.5, strokePx: 0.3 },
};

const listeners = new Set<() => void>();

export function getPrintDarknessLevel(): PrintDarknessLevel {
  try {
    if (typeof localStorage === 'undefined') return 3;
    const raw = Number(localStorage.getItem(UNIFIED_PRINT_DARKNESS_KEY));
    if (raw >= 1 && raw <= 5) return Math.round(raw) as PrintDarknessLevel;
  } catch {
    // ignore storage errors
  }
  return 3;
}

export function buildCommonPrintLayoutCss(): string {
  const T = UNIFIED_PRINT_THEME;
  return `
    /* ===== MY ERP SHOP — CENTRALIZED COMMON PRINT LAYOUT CSS ===== */
    .erp-common-print-doc,
    .erp-common-print-doc * {
      font-family: ${T.fontFamily} !important;
      box-sizing: border-box;
    }
    .erp-common-print-doc {
      background: #ffffff;
      color: ${T.textPrimary};
      font-size: 11px;
      line-height: 1.4;
      font-variant-numeric: tabular-nums;
    }
    .erp-common-print-doc .erp-common-table,
    .erp-common-print-doc table.erp-common-table {
      width: 100%;
      border-collapse: collapse;
      margin: 8px 0;
      font-size: 10.5px;
    }
    .erp-common-print-doc .erp-common-table th {
      background: ${T.tableHeaderBg};
      color: ${T.tableHeaderText} !important;
      font-weight: 700;
      text-align: left;
      padding: 6px 8px;
      border: 1px solid ${T.borderStrong};
      text-transform: uppercase;
      letter-spacing: 0.2px;
    }
    .erp-common-print-doc .erp-common-table td {
      padding: 5px 8px;
      border: 1px solid ${T.borderColor};
      color: ${T.textPrimary};
      vertical-align: top;
    }
    .erp-common-print-doc .erp-common-table tbody tr:nth-child(even) {
      background: ${T.tableStripeBg};
    }
    .erp-common-print-doc .erp-common-meta-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px 14px;
      padding: 8px 10px;
      background: ${T.tableStripeBg};
      border: 1px solid ${T.borderColor};
      border-radius: 4px;
      margin-bottom: 10px;
      font-size: 10.5px;
    }
    .erp-common-print-doc .erp-common-summary-box {
      border: 1.5px solid ${T.borderStrong};
      background: ${T.accentLightBg};
      border-radius: 4px;
      padding: 8px 10px;
      margin-top: 8px;
    }
    .erp-common-print-doc .erp-common-signatures {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 24px;
      margin-top: 20px;
      padding-top: 10px;
      border-top: 1px solid ${T.borderColor};
    }
    .erp-common-print-doc .erp-common-sig-line {
      border-bottom: 1px solid #000000;
      height: 22px;
      margin-bottom: 4px;
    }
    .erp-common-print-doc .erp-common-sig-label {
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      color: ${T.textMuted};
      text-align: center;
    }
    .erp-common-print-doc .erp-common-footer {
      margin-top: 12px;
      padding-top: 6px;
      border-top: 1.5px solid ${T.borderStrong};
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 9.5px;
      color: ${T.textMuted};
    }

    /* ===== CENTRALIZED THERMAL RECEIPT LAYOUT (58mm / 76mm / 80mm) ===== */
    .erp-common-print-thermal,
    .erp-common-print-thermal * {
      font-family: ${T.fontFamily} !important;
      box-sizing: border-box;
      color: ${T.thermalInk};
    }
    .erp-common-print-thermal {
      background: #ffffff;
      color: ${T.thermalInk};
      font-size: 11px;
      line-height: 1.35;
      font-variant-numeric: tabular-nums;
      margin: 0 auto;
    }
    .erp-common-print-thermal .erp-common-divider {
      border-top: 1px dashed #000000;
      margin: 6px 0;
    }
    .erp-common-print-thermal .erp-common-divider-solid {
      border-top: 1.5px solid #000000;
      margin: 6px 0;
    }
    .erp-common-print-thermal .erp-common-kv-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 6px;
      margin: 2px 0;
      font-size: 10.5px;
    }
    .erp-common-print-thermal .erp-common-total-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 6px;
      padding: 4px 0;
      border-top: 1.5px solid #000000;
      border-bottom: 1.5px solid #000000;
      font-size: 12px;
      font-weight: 800;
      margin: 6px 0;
    }
    .erp-common-print-thermal .erp-common-signatures {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      margin-top: 14px;
      padding-top: 6px;
    }
    .erp-common-print-thermal .erp-common-sig-line {
      border-bottom: 1px solid #000000;
      height: 18px;
      margin-bottom: 3px;
    }
    .erp-common-print-thermal .erp-common-sig-label {
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      text-align: center;
    }
    .erp-common-print-thermal .erp-common-footer {
      margin-top: 8px;
      padding-top: 5px;
      border-top: 1px dashed #000000;
      text-align: center;
      font-size: 9px;
      line-height: 1.3;
    }
  `;
}

export function buildUnifiedPrintCss(level: PrintDarknessLevel = getPrintDarknessLevel()): string {
  const preset = DARKNESS_PRESETS[level] || DARKNESS_PRESETS[3];
  const strokeRule = preset.strokePx > 0 ? `-webkit-text-stroke: ${preset.strokePx}px #000000;` : '';
  return `
    ${buildCommonPrintLayoutCss()}
    /* MY ERP SHOP Unified Print Font (Arial) & Real Working Print Darkness (Level ${level}) */
    @media print {
      body, body *, .erp-print-sheet, .erp-print-sheet *, .print-area, .print-area *,
      .erp-common-print-doc, .erp-common-print-doc *, .erp-common-print-thermal, .erp-common-print-thermal *,
      [data-erp-print-surface="true"], [data-erp-print-surface="true"] *,
      .barcode-sticker, .barcode-sticker *, svg text {
        font-family: ${UNIFIED_PRINT_FONT_FAMILY} !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body, .erp-print-sheet, .print-area, .erp-common-print-doc, .erp-common-print-thermal,
      [data-erp-print-surface="true"], .barcode-sticker {
        font-weight: ${preset.fontWeight} !important;
        color: ${preset.color} !important;
        filter: contrast(${preset.contrast}) !important;
        ${strokeRule}
      }
    }
    .erp-print-preview-surface, .erp-print-preview-surface *,
    .barcode-sticker, .barcode-sticker *, svg.barcode-svg text {
      font-family: ${UNIFIED_PRINT_FONT_FAMILY} !important;
    }
    .erp-print-preview-surface {
      font-weight: ${preset.fontWeight};
      color: ${preset.color};
      filter: contrast(${preset.contrast});
      ${strokeRule}
    }
  `;
}

export function applyUnifiedPrintStyle(level: PrintDarknessLevel = getPrintDarknessLevel()): void {
  if (typeof document === 'undefined') return;
  let tag = document.getElementById(STYLE_TAG_ID) as HTMLStyleElement | null;
  if (!tag) {
    tag = document.createElement('style');
    tag.id = STYLE_TAG_ID;
    document.head.appendChild(tag);
  }
  tag.textContent = buildUnifiedPrintCss(level);
  document.documentElement.dataset.erpPrintFont = 'Arial';
  document.documentElement.dataset.erpPrintDarkness = String(level);
}

export function setPrintDarknessLevel(level: PrintDarknessLevel): PrintDarknessLevel {
  const clamped = Math.min(5, Math.max(1, Math.round(level))) as PrintDarknessLevel;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(UNIFIED_PRINT_DARKNESS_KEY, String(clamped));
    }
  } catch {
    // ignore storage errors
  }
  applyUnifiedPrintStyle(clamped);
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore
    }
  });
  return clamped;
}

export function subscribeUnifiedPrintStyle(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
