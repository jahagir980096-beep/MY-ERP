import * as XLSX from 'xlsx';
import { StockCheckItem } from '../types/erp';
import { printHtmlInHiddenIframe } from './directPrint';
import { formatProductDisplayName } from './productSpecFormat';

export type StockCheckMode = 'system' | 'manual';

export interface StockCheckExportOptions {
  items: StockCheckItem[];
  mode: StockCheckMode;
  branchName: string;
  shopName: string;
  sessionNumber?: string;
  checkedBy?: string;
  dateStr: string;
  rowsPerColumn?: number;
  columnsPerPage?: number;
}

export interface StockCheckColumnBlock {
  blockIndex: number;
  startSn: number;
  endSn: number;
  items: Array<{ sn: number; item: StockCheckItem }>;
}

/**
 * Splits items into fixed-size column blocks (default 40 items per column, supports 30-45)
 * for clean column-by-column display, dense Excel grids, and multi-column PDF/Print sheets.
 */
export function buildStockCheckColumnBlocks(
  items: StockCheckItem[],
  rowsPerColumn = 40
): StockCheckColumnBlock[] {
  const safeRows = Math.max(20, Math.min(45, Math.round(rowsPerColumn) || 40));
  const blocks: StockCheckColumnBlock[] = [];
  for (let i = 0; i < items.length; i += safeRows) {
    const slice = items.slice(i, i + safeRows).map((item, offset) => ({
      sn: i + offset + 1,
      item,
    }));
    blocks.push({
      blockIndex: blocks.length,
      startSn: i + 1,
      endSn: i + slice.length,
      items: slice,
    });
  }
  return blocks;
}

function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSpreadsheetCell(val: string): string {
  const trimmed = val.trimStart();
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${val}`;
  }
  return val;
}

function resolveDisplayCode(it: StockCheckItem): string {
  return (it.barcode || it.itemCode || it.itemId || '').trim();
}

function resolveSystemCountValue(it: StockCheckItem): number {
  return it.physicalCount !== null && it.physicalCount !== undefined ? it.physicalCount : it.systemStock;
}

function resolveSystemDiffValue(it: StockCheckItem): number {
  return resolveSystemCountValue(it) - it.systemStock;
}

function formatDiffLabel(diff: number): string {
  if (diff === 0) return '0';
  return diff > 0 ? `+${diff}` : String(diff);
}

/**
 * Builds the dense Excel workbook (.xlsx) strictly for Stock Checking:
 * - Sheet 1 ("Stock Check Grid"): Clean column-by-column 2-block grid (40-45 rows per page)
 * - Sheet 2 ("All Items"): Flat compact table for Excel filtering/sorting
 * Manual Check leaves Stock Count completely blank; System Check auto-populates quantities.
 */
export function buildStockCheckingWorkbook(options: StockCheckExportOptions): XLSX.WorkBook {
  const {
    items,
    mode,
    branchName,
    shopName,
    sessionNumber,
    checkedBy,
    dateStr,
  } = options;
  const rowsPerColumn = Math.max(30, Math.min(45, Math.round(options.rowsPerColumn || 40)));
  const columnsPerPage = Math.max(1, Math.min(2, Math.round(options.columnsPerPage || 2)));
  const isManual = mode === 'manual';

  const blocks = buildStockCheckColumnBlocks(items, rowsPerColumn);
  const gridRows: (string | number)[][] = [];
  const rowHeights: Array<{ hpt: number }> = [];

  const titleModeLabel = isManual
    ? 'MANUAL CHECK (BLANK COUNT SHEET)'
    : 'SYSTEM CHECK (AUTO-POPULATED STOCK)';

  // Compact top banner rows
  gridRows.push([
    sanitizeSpreadsheetCell(`${shopName} — STOCK CHECKING SHEET (${titleModeLabel})`),
  ]);
  rowHeights.push({ hpt: 18 });

  gridRows.push([
    sanitizeSpreadsheetCell(
      `Branch: ${branchName} | Date: ${dateStr}${sessionNumber ? ` | Ref: ${sessionNumber}` : ''}${
        checkedBy ? ` | Staff: ${checkedBy}` : ''
      } | Items: ${items.length} | Layout: ${rowsPerColumn} rows/col`
    ),
  ]);
  rowHeights.push({ hpt: 14 });

  const blockHeaders = isManual
    ? ['#', 'Barcode / Code', 'Product Name', 'Physical Count']
    : ['#', 'Barcode / Code', 'Product Name', 'Sys', 'Count', 'Diff'];

  const emptyBlockRow = blockHeaders.map(() => '');

  const totalPages = Math.max(1, Math.ceil(blocks.length / columnsPerPage));

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    const pageBlocks: Array<StockCheckColumnBlock | null> = [];
    for (let c = 0; c < columnsPerPage; c++) {
      pageBlocks.push(blocks[pageIdx * columnsPerPage + c] || null);
    }

    if (pageIdx > 0) {
      gridRows.push([]);
      rowHeights.push({ hpt: 6 });
    }

    // Header row for this page's column blocks
    const headerRow: (string | number)[] = [];
    pageBlocks.forEach((_, cIdx) => {
      if (cIdx > 0) headerRow.push(''); // narrow spacer column between column blocks
      headerRow.push(...blockHeaders);
    });
    gridRows.push(headerRow);
    rowHeights.push({ hpt: 16 });

    const maxRowsInPage = Math.max(
      1,
      ...pageBlocks.map((b) => (b ? b.items.length : 0))
    );

    for (let r = 0; r < maxRowsInPage; r++) {
      const rowData: (string | number)[] = [];
      pageBlocks.forEach((blk, cIdx) => {
        if (cIdx > 0) rowData.push('');
        const entry = blk?.items[r];
        if (!entry) {
          rowData.push(...emptyBlockRow);
          return;
        }
        const { sn, item } = entry;
        const codeStr = sanitizeSpreadsheetCell(resolveDisplayCode(item));
        const nameStr = sanitizeSpreadsheetCell(formatProductDisplayName(item.productName, item.ram, item.storage));

        if (isManual) {
          // Manual Check Mode: stock count cell is strictly blank
          rowData.push(sn, codeStr, nameStr, '');
        } else {
          const countVal = resolveSystemCountValue(item);
          const diffVal = countVal - item.systemStock;
          rowData.push(sn, codeStr, nameStr, item.systemStock, countVal, diffVal);
        }
      });
      gridRows.push(rowData);
      rowHeights.push({ hpt: 13.5 });
    }
  }

  const wsGrid = XLSX.utils.aoa_to_sheet(gridRows);
  const singleBlockCols = isManual
    ? [{ wch: 4.5 }, { wch: 15 }, { wch: 30 }, { wch: 13 }]
    : [{ wch: 4.5 }, { wch: 14 }, { wch: 26 }, { wch: 6.5 }, { wch: 7 }, { wch: 6.5 }];
  const allCols: Array<{ wch: number }> = [];
  for (let c = 0; c < columnsPerPage; c++) {
    if (c > 0) allCols.push({ wch: 2.2 });
    allCols.push(...singleBlockCols);
  }
  wsGrid['!cols'] = allCols;
  wsGrid['!rows'] = rowHeights;

  // Compact landscape print margins for Excel printing (fits 40-45 rows per page cleanly)
  (wsGrid as any)['!margins'] = {
    left: 0.25,
    right: 0.25,
    top: 0.3,
    bottom: 0.3,
    header: 0.15,
    footer: 0.15,
  };
  (wsGrid as any)['!pageSetup'] = {
    orientation: 'landscape',
    paperSize: 9, // A4
    fitToWidth: 1,
    fitToHeight: 0,
  };

  // Sheet 2: Compact flat table for easy Excel filtering/sorting
  const flatRows: (string | number)[][] = [
    isManual
      ? ['#', 'Barcode / Code', 'Product Name', 'Category', 'Physical Count', 'Remarks']
      : ['#', 'Barcode / Code', 'Product Name', 'Category', 'System Stock', 'Physical Count', 'Short', 'Excess', 'Status'],
    ...items.map((it, idx) => {
      const codeStr = sanitizeSpreadsheetCell(resolveDisplayCode(it));
      const nameStr = sanitizeSpreadsheetCell(formatProductDisplayName(it.productName, it.ram, it.storage));
      const catStr = sanitizeSpreadsheetCell(it.category || '');
      if (isManual) {
        return [idx + 1, codeStr, nameStr, catStr, '', ''];
      }
      const cnt = resolveSystemCountValue(it);
      const diff = cnt - it.systemStock;
      const shortQ = diff < 0 ? Math.abs(diff) : 0;
      const excessQ = diff > 0 ? diff : 0;
      const st = shortQ > 0 ? 'Short Stock' : excessQ > 0 ? 'Excess Stock' : 'Stock OK';
      return [idx + 1, codeStr, nameStr, catStr, it.systemStock, cnt, shortQ, excessQ, st];
    }),
  ];
  const wsFlat = XLSX.utils.aoa_to_sheet(flatRows);
  wsFlat['!cols'] = isManual
    ? [{ wch: 5 }, { wch: 16 }, { wch: 34 }, { wch: 16 }, { wch: 14 }, { wch: 18 }]
    : [{ wch: 5 }, { wch: 16 }, { wch: 34 }, { wch: 16 }, { wch: 11 }, { wch: 12 }, { wch: 8 }, { wch: 8 }, { wch: 13 }];
  wsFlat['!rows'] = flatRows.map((_, i) => ({ hpt: i === 0 ? 17 : 13.5 }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsGrid, 'Stock Check Grid');
  XLSX.utils.book_append_sheet(wb, wsFlat, 'All Items');
  return wb;
}

export function exportStockCheckingExcel(options: StockCheckExportOptions): string {
  const wb = buildStockCheckingWorkbook(options);
  const safeBranch = (options.branchName || 'Branch').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const modeTag = options.mode === 'manual' ? 'ManualCheck' : 'SystemCheck';
  const fileName = `StockCheck_${modeTag}_${safeBranch}_${options.dateStr}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

/**
 * Generates clean, compact, dense Excel-style A4 Landscape print HTML (40-45 rows per page,
 * arranged in 2 side-by-side column blocks of 30-45 items per block).
 */
export function buildStockCheckingDensePrintHtml(options: StockCheckExportOptions): string {
  const {
    items,
    mode,
    branchName,
    shopName,
    sessionNumber,
    checkedBy,
    dateStr,
  } = options;
  const rowsPerColumn = Math.max(30, Math.min(45, Math.round(options.rowsPerColumn || 40)));
  const columnsPerPage = Math.max(1, Math.min(2, Math.round(options.columnsPerPage || 2)));
  const isManual = mode === 'manual';

  const blocks = buildStockCheckColumnBlocks(items, rowsPerColumn);
  const totalPages = Math.max(1, Math.ceil(blocks.length / columnsPerPage));
  const modeTitle = isManual
    ? 'MANUAL CHECK — BLANK COUNT SHEET'
    : 'SYSTEM CHECK — AUTO-POPULATED SHEET';

  // Scale row height tightly so 40-45 rows ALWAYS fit cleanly on a single A4 landscape page
  const rowFontPx = rowsPerColumn >= 43 ? 8.2 : rowsPerColumn >= 38 ? 8.7 : 9.4;
  const rowPadY = rowsPerColumn >= 43 ? '1px' : rowsPerColumn >= 38 ? '1.4px' : '2px';

  const pagesHtml: string[] = [];

  for (let p = 0; p < totalPages; p++) {
    const pageBlocks: Array<StockCheckColumnBlock | null> = [];
    for (let c = 0; c < columnsPerPage; c++) {
      pageBlocks.push(blocks[p * columnsPerPage + c] || null);
    }

    const blockTablesHtml = pageBlocks
      .map((blk) => {
        if (!blk) {
          return `<div class="sc-col-empty"></div>`;
        }
        const rowsHtml = blk.items
          .map(({ sn, item }) => {
            const code = escapeHtml(resolveDisplayCode(item));
            const name = escapeHtml(formatProductDisplayName(item.productName, item.ram, item.storage));
            if (isManual) {
              return `<tr>
                <td class="c-sn">${sn}</td>
                <td class="c-code">${code}</td>
                <td class="c-name">${name}</td>
                <td class="c-blank"></td>
              </tr>`;
            }
            const cnt = resolveSystemCountValue(item);
            const diff = resolveSystemDiffValue(item);
            const diffCls = diff < 0 ? 'c-neg' : diff > 0 ? 'c-pos' : 'c-zero';
            return `<tr>
              <td class="c-sn">${sn}</td>
              <td class="c-code">${code}</td>
              <td class="c-name">${name}</td>
              <td class="c-num">${item.systemStock}</td>
              <td class="c-num c-bold">${cnt}</td>
              <td class="c-num ${diffCls}">${escapeHtml(formatDiffLabel(diff))}</td>
            </tr>`;
          })
          .join('');

        return `<table class="sc-grid">
          <colgroup>
            ${
              isManual
                ? `<col style="width:7%;" /><col style="width:21%;" /><col style="width:55%;" /><col style="width:17%;" />`
                : `<col style="width:6%;" /><col style="width:19%;" /><col style="width:48%;" /><col style="width:9%;" /><col style="width:9%;" /><col style="width:9%;" />`
            }
          </colgroup>
          <thead>
            <tr>
              <th class="c-sn">#</th>
              <th class="c-left">Barcode / Code</th>
              <th class="c-left">Product Name</th>
              ${
                isManual
                  ? `<th class="c-center">Stock Count</th>`
                  : `<th class="c-num">Sys</th><th class="c-num">Count</th><th class="c-num">Diff</th>`
              }
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>`;
      })
      .join('');

    const firstSn = pageBlocks[0]?.startSn ?? 0;
    const lastBlock = [...pageBlocks].reverse().find((b) => b !== null);
    const lastSn = lastBlock?.endSn ?? 0;

    pagesHtml.push(`
      <section class="sc-page ${p < totalPages - 1 ? 'sc-page-break' : ''}">
        <header class="sc-header">
          <div class="sc-h-left">
            <span class="sc-shop">${escapeHtml(shopName)}</span>
            <span class="sc-sep">|</span>
            <span class="sc-mode">${escapeHtml(modeTitle)}</span>
          </div>
          <div class="sc-h-right">
            <span>Branch: <strong>${escapeHtml(branchName)}</strong></span>
            ${sessionNumber ? `<span>Ref: <strong>${escapeHtml(sessionNumber)}</strong></span>` : ''}
            <span>Date: <strong>${escapeHtml(dateStr)}</strong></span>
            <span>Items: <strong>${firstSn}-${lastSn} / ${items.length}</strong></span>
            <span>Page <strong>${p + 1}/${totalPages}</strong></span>
          </div>
        </header>
        <div class="sc-columns ${columnsPerPage === 1 ? 'sc-columns-1' : 'sc-columns-2'}">
          ${blockTablesHtml}
        </div>
        <footer class="sc-footer">
          <span>Checked By: ${escapeHtml(checkedBy || '____________________')}</span>
          <span>Verified By: ________________________</span>
          <span>Signature &amp; Date: ________________________</span>
        </footer>
      </section>
    `);
  }

  return `
    <style>
      .sc-page {
        width: 100%;
        font-family: Arial, Helvetica, sans-serif;
        color: #000000;
        background: #ffffff;
        box-sizing: border-box;
      }
      .sc-page-break {
        page-break-after: always;
        break-after: page;
      }
      .sc-header {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: 8px;
        border-bottom: 1.5px solid #000000;
        padding-bottom: 3px;
        margin-bottom: 4px;
        font-size: 9px;
      }
      .sc-shop {
        font-weight: 800;
        font-size: 10.5px;
        text-transform: uppercase;
      }
      .sc-sep {
        margin: 0 5px;
        color: #555;
      }
      .sc-mode {
        font-weight: 700;
        font-size: 9px;
        padding: 1px 5px;
        border: 1px solid #000;
        letter-spacing: 0.02em;
      }
      .sc-h-right {
        display: flex;
        gap: 8px;
        font-size: 8.5px;
        white-space: nowrap;
      }
      .sc-columns {
        display: grid;
        gap: 8px;
        align-items: start;
      }
      .sc-columns-2 {
        grid-template-columns: 1fr 1fr;
      }
      .sc-columns-1 {
        grid-template-columns: 1fr;
      }
      .sc-grid {
        width: 100%;
        border-collapse: collapse;
        table-layout: fixed;
        font-size: ${rowFontPx}px;
        line-height: 1.15;
      }
      .sc-grid th, .sc-grid td {
        border: 0.6pt solid #111111;
        padding: ${rowPadY} 3px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        vertical-align: middle;
      }
      .sc-grid thead th {
        background: #e5e7eb;
        font-weight: 700;
        font-size: ${Math.max(7.8, rowFontPx - 0.3)}px;
        text-transform: uppercase;
        padding: 2.5px 3px;
      }
      .sc-grid tbody tr:nth-child(even) td:not(.c-blank) {
        background: #f8fafc;
      }
      .c-sn { text-align: center; font-family: monospace; color: #222; }
      .c-code { font-family: monospace; text-align: left; }
      .c-name { text-align: left; font-weight: 500; }
      .c-left { text-align: left; }
      .c-center { text-align: center; }
      .c-num { text-align: right; font-family: monospace; font-variant-numeric: tabular-nums; }
      .c-bold { font-weight: 700; }
      .c-blank { background: #ffffff !important; height: 100%; }
      .c-neg { color: #b91c1c; font-weight: 700; }
      .c-pos { color: #1d4ed8; font-weight: 700; }
      .c-zero { color: #166534; }
      .sc-footer {
        display: flex;
        justify-content: space-between;
        margin-top: 5px;
        padding-top: 3px;
        border-top: 0.75pt solid #333;
        font-size: 8.5px;
      }
    </style>
    ${pagesHtml.join('')}
  `;
}

export function printStockCheckingDenseSheet(options: StockCheckExportOptions): void {
  const html = buildStockCheckingDensePrintHtml(options);
  const modeTag = options.mode === 'manual' ? 'Manual-Check' : 'System-Check';
  printHtmlInHiddenIframe(html, {
    title: `Stock-Checking-${modeTag}-${options.branchName}-${options.dateStr}`,
    pageCss: 'size: A4 landscape; margin: 5mm 6mm;',
    dir: 'ltr',
    excludeGlobalStyles: true,
  });
}

// ---------------------------------------------------------------------------
// Direct Vector PDF 1.4 Generator (Zero external deps, crisp Excel-style grid)
// ---------------------------------------------------------------------------

function toPdfAscii(raw: string | number | null | undefined, maxChars?: number): string {
  const clean = String(raw ?? '')
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const sliced = maxChars && clean.length > maxChars ? `${clean.slice(0, Math.max(1, maxChars - 1))}.` : clean;
  return sliced.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * Generates a real, self-contained vector PDF 1.4 binary (Uint8Array) of the dense
 * Excel-style column-by-column Stock Checking sheet (40-45 rows per column block,
 * 2 column blocks per A4 Landscape page).
 */
export function buildStockCheckingPdfBytes(options: StockCheckExportOptions): Uint8Array {
  const {
    items,
    mode,
    branchName,
    shopName,
    sessionNumber,
    checkedBy,
    dateStr,
  } = options;
  const rowsPerColumn = Math.max(30, Math.min(45, Math.round(options.rowsPerColumn || 40)));
  const columnsPerPage = Math.max(1, Math.min(2, Math.round(options.columnsPerPage || 2)));
  const isManual = mode === 'manual';

  // A4 Landscape dimensions in PDF points (1 pt = 1/72 inch)
  const pageW = 841.89;
  const pageH = 595.28;
  const marginL = 16;
  const marginR = 16;
  const marginT = 16;
  const marginB = 16;
  const headerH = 22;
  const footerH = 14;
  const tableHeaderH = 13.5;
  const gutter = columnsPerPage === 2 ? 10 : 0;

  const usableW = pageW - marginL - marginR;
  const blockW = (usableW - gutter * (columnsPerPage - 1)) / columnsPerPage;
  const gridTopY = pageH - marginT - headerH;
  const gridBottomY = marginB + footerH;
  const availRowsH = gridTopY - tableHeaderH - gridBottomY;
  const rowH = Number((availRowsH / rowsPerColumn).toFixed(3));
  const fontSize = rowsPerColumn >= 43 ? 6.4 : rowsPerColumn >= 38 ? 6.9 : 7.5;
  const headerFontSize = Math.max(6.2, fontSize - 0.2);

  const blocks = buildStockCheckColumnBlocks(items, rowsPerColumn);
  const totalPages = Math.max(1, Math.ceil(blocks.length / columnsPerPage));
  const modeLabel = isManual ? 'MANUAL CHECK (BLANK COUNT)' : 'SYSTEM CHECK (AUTO-POPULATED)';

  // Column proportions inside each block
  const colDefs = isManual
    ? [
        { label: '#', ratio: 0.065, align: 'center' as const },
        { label: 'Barcode/Code', ratio: 0.205, align: 'left' as const },
        { label: 'Product Name', ratio: 0.55, align: 'left' as const },
        { label: 'Stock Count', ratio: 0.18, align: 'center' as const },
      ]
    : [
        { label: '#', ratio: 0.06, align: 'center' as const },
        { label: 'Barcode/Code', ratio: 0.19, align: 'left' as const },
        { label: 'Product Name', ratio: 0.48, align: 'left' as const },
        { label: 'Sys', ratio: 0.09, align: 'right' as const },
        { label: 'Count', ratio: 0.09, align: 'right' as const },
        { label: 'Diff', ratio: 0.09, align: 'right' as const },
      ];

  const colWidths = colDefs.map((c) => c.ratio * blockW);

  const approxCharWidth = (fs: number) => fs * 0.54;

  const drawText = (
    cmds: string[],
    text: string,
    x: number,
    y: number,
    fs: number,
    bold = false,
    align: 'left' | 'right' | 'center' = 'left',
    cellW = 0
  ) => {
    const safe = toPdfAscii(text);
    if (!safe) return;
    let drawX = x;
    if (align === 'right' && cellW > 0) {
      const estW = safe.length * approxCharWidth(fs);
      drawX = Math.max(x + 1.5, x + cellW - estW - 2.5);
    } else if (align === 'center' && cellW > 0) {
      const estW = safe.length * approxCharWidth(fs);
      drawX = Math.max(x + 1.5, x + (cellW - estW) / 2);
    } else {
      drawX = x + 2.5;
    }
    cmds.push(
      `BT /${bold ? 'F2' : 'F1'} ${fs.toFixed(1)} Tf ${drawX.toFixed(2)} ${y.toFixed(2)} Td (${safe}) Tj ET`
    );
  };

  const pageStreams: string[] = [];

  for (let p = 0; p < totalPages; p++) {
    const cmds: string[] = [];
    const pageBlocks: Array<StockCheckColumnBlock | null> = [];
    for (let c = 0; c < columnsPerPage; c++) {
      pageBlocks.push(blocks[p * columnsPerPage + c] || null);
    }

    const firstSn = pageBlocks[0]?.startSn ?? 0;
    const lastBlock = [...pageBlocks].reverse().find((b) => b !== null);
    const lastSn = lastBlock?.endSn ?? 0;

    // Header text + bottom rule
    cmds.push('0 0 0 rg 0 0 0 RG');
    drawText(
      cmds,
      `${shopName.toUpperCase()}  |  STOCK CHECKING — ${modeLabel}`,
      marginL - 2.5,
      pageH - marginT - 10,
      9.2,
      true
    );
    const metaRight = `Branch: ${branchName}${sessionNumber ? ` | ${sessionNumber}` : ''} | Date: ${dateStr} | Items ${firstSn}-${lastSn}/${items.length} | Pg ${p + 1}/${totalPages}`;
    drawText(
      cmds,
      metaRight,
      marginL,
      pageH - marginT - 10,
      7.4,
      false,
      'right',
      usableW
    );
    cmds.push(`1.0 w ${marginL.toFixed(2)} ${(gridTopY + 3).toFixed(2)} m ${(pageW - marginR).toFixed(2)} ${(gridTopY + 3).toFixed(2)} l S`);

    // Render each column block
    pageBlocks.forEach((blk, cIdx) => {
      if (!blk) return;
      const startX = marginL + cIdx * (blockW + gutter);
      const numRows = blk.items.length;
      const totalBlockH = tableHeaderH + numRows * rowH;
      const bottomY = gridTopY - totalBlockH;

      // Shaded table header background
      cmds.push('0.90 0.91 0.93 rg');
      cmds.push(`${startX.toFixed(2)} ${(gridTopY - tableHeaderH).toFixed(2)} ${blockW.toFixed(2)} ${tableHeaderH.toFixed(2)} re f`);

      // Subtle zebra stripes for even rows (skip the blank count column in manual mode so it stays pure white)
      const stripeW = isManual ? blockW - colWidths[colWidths.length - 1] : blockW;
      cmds.push('0.97 0.98 0.99 rg');
      for (let r = 0; r < numRows; r++) {
        if (r % 2 === 1) {
          const ry = gridTopY - tableHeaderH - (r + 1) * rowH;
          cmds.push(`${startX.toFixed(2)} ${ry.toFixed(2)} ${stripeW.toFixed(2)} ${rowH.toFixed(2)} re f`);
        }
      }

      // Crisp gridlines (outer + horizontal + vertical)
      cmds.push('0 0 0 rg 0.15 0.15 0.15 RG 0.45 w');
      // Horizontal lines
      cmds.push(`${startX.toFixed(2)} ${gridTopY.toFixed(2)} m ${(startX + blockW).toFixed(2)} ${gridTopY.toFixed(2)} l S`);
      cmds.push(`${startX.toFixed(2)} ${(gridTopY - tableHeaderH).toFixed(2)} m ${(startX + blockW).toFixed(2)} ${(gridTopY - tableHeaderH).toFixed(2)} l S`);
      for (let r = 1; r <= numRows; r++) {
        const y = gridTopY - tableHeaderH - r * rowH;
        cmds.push(`${startX.toFixed(2)} ${y.toFixed(2)} m ${(startX + blockW).toFixed(2)} ${y.toFixed(2)} l S`);
      }
      // Vertical lines
      let vx = startX;
      cmds.push(`${vx.toFixed(2)} ${gridTopY.toFixed(2)} m ${vx.toFixed(2)} ${bottomY.toFixed(2)} l S`);
      for (const cw of colWidths) {
        vx += cw;
        cmds.push(`${vx.toFixed(2)} ${gridTopY.toFixed(2)} m ${vx.toFixed(2)} ${bottomY.toFixed(2)} l S`);
      }

      // Header labels
      cmds.push('0 0 0 rg');
      let hx = startX;
      const headerTextY = gridTopY - tableHeaderH + (tableHeaderH - headerFontSize) / 2 + 1.2;
      colDefs.forEach((col, ci) => {
        drawText(cmds, col.label, hx, headerTextY, headerFontSize, true, col.align, colWidths[ci]);
        hx += colWidths[ci];
      });

      // Data rows
      blk.items.forEach(({ sn, item }, rIdx) => {
        const rowBottomY = gridTopY - tableHeaderH - (rIdx + 1) * rowH;
        const textY = rowBottomY + (rowH - fontSize) / 2 + 1.1;
        const codeMaxChars = Math.max(8, Math.floor((colWidths[1] - 5) / approxCharWidth(fontSize)));
        const nameMaxChars = Math.max(12, Math.floor((colWidths[2] - 5) / approxCharWidth(fontSize)));

        const codeStr = toPdfAscii(resolveDisplayCode(item), codeMaxChars);
        const nameStr = toPdfAscii(formatProductDisplayName(item.productName, item.ram, item.storage), nameMaxChars);

        let rx = startX;
        drawText(cmds, String(sn), rx, textY, fontSize, false, 'center', colWidths[0]);
        rx += colWidths[0];
        drawText(cmds, codeStr, rx, textY, fontSize, false, 'left', colWidths[1]);
        rx += colWidths[1];
        drawText(cmds, nameStr, rx, textY, fontSize, false, 'left', colWidths[2]);
        rx += colWidths[2];

        if (!isManual) {
          const cnt = resolveSystemCountValue(item);
          const diff = cnt - item.systemStock;
          drawText(cmds, String(item.systemStock), rx, textY, fontSize, false, 'right', colWidths[3]);
          rx += colWidths[3];
          drawText(cmds, String(cnt), rx, textY, fontSize, true, 'right', colWidths[4]);
          rx += colWidths[4];
          drawText(cmds, formatDiffLabel(diff), rx, textY, fontSize, diff !== 0, 'right', colWidths[5]);
        }
        // In Manual Check Mode, colWidths[3] (Stock Count) is intentionally left 100% blank!
      });
    });

    // Footer signature strip
    cmds.push('0 0 0 rg 0.3 0.3 0.3 RG 0.5 w');
    cmds.push(`${marginL.toFixed(2)} ${(marginB + footerH - 2).toFixed(2)} m ${(pageW - marginR).toFixed(2)} ${(marginB + footerH - 2).toFixed(2)} l S`);
    drawText(
      cmds,
      `Checked By: ${checkedBy || '________________________'}`,
      marginL - 2.5,
      marginB + 2.5,
      7.4,
      false
    );
    drawText(
      cmds,
      'Verified By: ________________________',
      marginL,
      marginB + 2.5,
      7.4,
      false,
      'center',
      usableW
    );
    drawText(
      cmds,
      'Signature & Date: ________________________',
      marginL,
      marginB + 2.5,
      7.4,
      false,
      'right',
      usableW
    );

    pageStreams.push(cmds.join('\n'));
  }

  // Assemble PDF 1.4 document with exact byte offsets
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let byteOffset = 0;
  const offsets: number[] = [0]; // object 0 is free

  const pushStr = (s: string) => {
    const bytes = encoder.encode(s);
    chunks.push(bytes);
    byteOffset += bytes.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  const writeObj = (objNum: number, body: string) => {
    offsets[objNum] = byteOffset;
    pushStr(`${objNum} 0 obj\n${body}\nendobj\n`);
  };

  const pageObjNums: number[] = [];
  const firstPageObjNum = 5;
  for (let i = 0; i < pageStreams.length; i++) {
    pageObjNums.push(firstPageObjNum + i * 2 + 1);
  }

  // 1: Catalog
  writeObj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  // 2: Pages
  writeObj(
    2,
    `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>`
  );
  // 3 & 4: Standard Helvetica & Helvetica-Bold fonts
  writeObj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  writeObj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  // Content stream + Page object pairs
  pageStreams.forEach((streamStr, idx) => {
    const contentObjNum = firstPageObjNum + idx * 2;
    const pageObjNum = contentObjNum + 1;
    const streamLen = encoder.encode(streamStr).length;
    writeObj(contentObjNum, `<< /Length ${streamLen} >>\nstream\n${streamStr}\nendstream`);
    writeObj(
      pageObjNum,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>`
    );
  });

  const xrefStart = byteOffset;
  const totalObjs = offsets.length;
  pushStr(`xref\n0 ${totalObjs}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < totalObjs; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`
  );

  const result = new Uint8Array(byteOffset);
  let pos = 0;
  for (const chunk of chunks) {
    result.set(chunk, pos);
    pos += chunk.length;
  }
  return result;
}

export function exportStockCheckingPdf(options: StockCheckExportOptions): string {
  const pdfBytes = buildStockCheckingPdfBytes(options);
  const safeBranch = (options.branchName || 'Branch').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const modeTag = options.mode === 'manual' ? 'ManualCheck' : 'SystemCheck';
  const fileName = `StockCheck_${modeTag}_${safeBranch}_${options.dateStr}.pdf`;

  const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  return fileName;
}
