import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X, FileText, Receipt } from 'lucide-react';
import { PaymentVoucher, VoucherPaymentType } from '../types/erp';
import { erpStore } from '../services/erpStore';
import { amountToQarWords } from '../utils/numberToWords';
import { printHtmlInHiddenIframe } from '../utils/directPrint';
import {
  renderCommonPrintHeaderHtml,
  resolveCommonPrintHeaderData,
} from '../utils/commonPrintHeader';
import {
  computeReceiptPrintMetrics,
  ComputedReceiptPrintMetrics,
  useGlobalReceiptPrintAdjustment,
} from '../services/receiptPrintAdjustmentService';

export type VoucherPrintFormat = 'A4' | 'EPSON_76MM' | 'A5';

interface PaymentVoucherPrintModalProps {
  voucher: PaymentVoucher;
  onClose: () => void;
}

export interface ResolvedVoucherBranchHeader {
  branchId: string;
  branchCode: string;
  branchName: string;
  shopName: string;
  shopNameAr: string;
  address: string;
  phone: string;
  taxInfo: string;
}

export function resolveVoucherBranchHeader(pv: PaymentVoucher): ResolvedVoucherBranchHeader {
  const snap = pv.branchSnapshot;
  const fallback = erpStore.getBranchSnapshot(pv.branchId);
  const shopName =
    (snap?.shopName || pv.branchShopName || snap?.branchName || pv.branchName || fallback.branchShopName || fallback.branchName || 'Branch').trim();
  const branchName =
    (snap?.branchName || pv.branchName || fallback.branchName || shopName).trim();
  const branchCode =
    (snap?.branchCode || pv.branchCode || fallback.branchCode || '').trim();
  const shopNameAr =
    (snap?.shopNameAr || fallback.branchShopNameAr || '').trim();
  const address =
    (snap?.address || pv.branchAddress || fallback.branchAddress || '').trim();
  const phone =
    (snap?.phone || pv.branchPhone || fallback.branchPhone || '').trim();
  const taxInfo =
    (snap?.taxInfo || pv.branchTaxInfo || fallback.branchTaxInfo || '').trim();

  return {
    branchId: pv.branchId,
    branchCode,
    branchName,
    shopName,
    shopNameAr,
    address,
    phone,
    taxInfo,
  };
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDmy(ymd: string): string {
  if (!ymd) return '';
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return ymd;
  return `${m[3]}/${m[2]}/${m[1].slice(-2)}`;
}

function formatNum(val: number): string {
  return Number(val || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function inferVoucherPayType(pv: PaymentVoucher): VoucherPaymentType {
  if (pv.voucherPaymentType) return pv.voucherPaymentType;
  if (pv.paymentMode === 'cash') return 'cash';
  if (pv.paymentMode === 'card') return 'card';
  const acc = (pv.cashOrBankAccount || '').toLowerCase();
  if (acc.includes('cheque') || acc.includes('chq')) return 'cheque';
  if (acc.includes('tt') || acc.includes('wire')) return 'tt';
  return 'bank';
}

function resolveSupplierBalances(pv: PaymentVoucher): { prevBal: number; remBal: number; totalDisc: number } {
  const currentLiveBal = erpStore.getBranchPartyBalance(pv.supplierId, pv.branchId);
  const totalDisc = Number(pv.totalDiscount || 0);
  const prevBal =
    pv.previousSupplierBalance !== undefined
      ? pv.previousSupplierBalance
      : Number((currentLiveBal - pv.amount - totalDisc).toFixed(2));
  const remBal =
    pv.remainingSupplierBalance !== undefined
      ? pv.remainingSupplierBalance
      : currentLiveBal;
  return { prevBal, remBal, totalDisc };
}

function buildEpson76mmHtmlAndCss(
  pv: PaymentVoucher,
  header: ResolvedVoucherBranchHeader,
  metrics: ComputedReceiptPrintMetrics
): { bodyHtml: string; pageCss: string; extraCss: string; previewWidthMm: number } {
  const contentMm = metrics.unscaledWidthMm; // ~63.5mm safe inside 76mm Epson TM-U220
  const padL = metrics.padLeftMm;
  const padR = Math.max(2, metrics.padRightMm);
  const { prevBal, remBal, totalDisc } = resolveSupplierBalances(pv);
  const payTypeLabel = inferVoucherPayType(pv).toUpperCase();
  const cleared = pv.clearedInvoices || [];
  const clearedCount = cleared.filter((c) => Number(c.remainingAfter || 0) <= 0.005).length;
  const partialCount = cleared.length - clearedCount;

  const billRowsHtml =
    cleared.length > 0
      ? cleared
          .map((inv) => {
            const isPaid = Number(inv.remainingAfter || 0) <= 0.005;
            const statusText = isPaid ? 'CLEARED' : 'PARTIAL';
            const billLabel = inv.supplierBillNumber && inv.supplierBillNumber !== inv.refNo
              ? `${inv.refNo} (${inv.supplierBillNumber})`
              : inv.refNo;
            return `
              <tr class="ep-bill-row">
                <td colspan="3" class="ep-bill-head">${escapeHtml(billLabel)} · ${escapeHtml(formatDmy(inv.date))} <span class="ep-tag">[${statusText}]</span></td>
              </tr>
              <tr class="ep-bill-vals">
                <td>Orig: ${formatNum(inv.invoiceAmount)}</td>
                <td class="ep-r">Paid: ${formatNum(inv.clearingAmt)}</td>
                <td class="ep-r">Due: ${formatNum(inv.remainingAfter)}</td>
              </tr>
            `;
          })
          .join('')
      : `<tr><td colspan="3" class="ep-center ep-muted">${
          pv.isAdvancePv
            ? 'Advance Payment (On-Account)'
            : pv.purchaseReference
            ? `Ref: ${escapeHtml(pv.purchaseReference)}`
            : 'On-Account Supplier Settlement'
        }</td></tr>`;

  const commonHeader = resolveCommonPrintHeaderData(pv.branchId, {
    shopNameEn: header.shopName,
    shopNameAr: header.shopNameAr,
    branchTitle: header.branchName,
    address: header.address,
    phone: header.phone,
    crNumber: header.taxInfo,
  });
  const commonHeaderHtml = renderCommonPrintHeaderHtml(commonHeader, {
    layout: 'thermal76',
    documentTitle: 'SUPPLIER PAYMENT VOUCHER',
    documentSubtitle: (pv.status || 'posted').toUpperCase(),
  });

  const bodyHtml = `
    <div class="ep-slip">
      ${commonHeaderHtml}

      <table class="ep-meta">
        <tr><td class="ep-k">PV No:</td><td class="ep-r ep-em">${escapeHtml(pv.pvNumber)}</td></tr>
        <tr><td class="ep-k">Date:</td><td class="ep-r">${escapeHtml(formatDmy(pv.date))}</td></tr>
        <tr><td class="ep-k">Supplier:</td><td class="ep-r ep-em">${escapeHtml(pv.supplierName)}</td></tr>
        <tr><td class="ep-k">Mode:</td><td class="ep-r">${escapeHtml(payTypeLabel)} (${escapeHtml(pv.cashOrBankAccount)})</td></tr>
        ${pv.mpvNo ? `<tr><td class="ep-k">Ref/MPV:</td><td class="ep-r">${escapeHtml(pv.mpvNo)}</td></tr>` : ''}
        <tr><td class="ep-k">Prepared:</td><td class="ep-r">${escapeHtml(pv.preparedBy || pv.createdBy)}</td></tr>
      </table>

      ${pv.beingFor ? `<div class="ep-note">Note: ${escapeHtml(pv.beingFor)}</div>` : ''}

      <div class="ep-sep"></div>

      <div class="ep-sec-title">BILL-WISE SETTLEMENT (${cleared.length > 0 ? `${clearedCount} Cleared, ${partialCount} Partial` : pv.isAdvancePv ? 'Advance' : 'On-Account'})</div>
      <table class="ep-bills">
        <tbody>${billRowsHtml}</tbody>
      </table>

      <div class="ep-sep"></div>

      <table class="ep-meta">
        <tr><td class="ep-k">Prev Supplier Bal:</td><td class="ep-r">QAR ${formatNum(prevBal)}</td></tr>
        ${totalDisc > 0 ? `<tr><td class="ep-k">Discount:</td><td class="ep-r">QAR ${formatNum(totalDisc)}</td></tr>` : ''}
        <tr class="ep-total-row"><td>TOTAL PAID:</td><td class="ep-r">QAR ${formatNum(pv.amount)}</td></tr>
        <tr><td class="ep-k">Remaining Bal:</td><td class="ep-r ep-em">QAR ${formatNum(remBal)}</td></tr>
      </table>

      <div class="ep-words">${escapeHtml(amountToQarWords(pv.amount))}</div>

      <div class="ep-sig-wrap">
        <div class="ep-sig-line">Prepared: ${escapeHtml(pv.preparedBy || pv.createdBy)}</div>
        <div class="ep-sig-line">Receiver Sign: ___________________</div>
      </div>
    </div>
  `;

  const extraCss = `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: ${contentMm}mm !important;
      max-width: ${contentMm}mm !important;
      background: #ffffff !important;
      color: #000000 !important;
      font-family: Verdana, Tahoma, Arial, sans-serif !important;
      font-size: 11.5px !important;
      font-weight: 400 !important;
      line-height: 1.32 !important;
      overflow-x: hidden !important;
    }
    .ep-slip {
      width: 100%;
      padding: 1.5mm ${padR}mm 2.5mm ${padL}mm;
      color: #000000;
    }
    .ep-center { text-align: center; }
    .ep-shop { font-size: 14px; font-weight: 600; line-height: 1.2; word-break: break-word; }
    .ep-sub { font-size: 10.5px; line-height: 1.25; word-break: break-word; }
    .ep-doc-title { font-size: 12px; font-weight: 600; margin-top: 3px; letter-spacing: 0.3px; }
    .ep-status { font-size: 10px; margin-top: 1px; }
    .ep-sep { border-top: 1px dashed #000; margin: 4px 0; }
    .ep-meta { width: 100%; border-collapse: collapse; table-layout: fixed; }
    .ep-meta td { padding: 1px 0; vertical-align: top; word-break: break-word; font-size: 11px; }
    .ep-k { width: 42%; }
    .ep-r { text-align: right; font-variant-numeric: tabular-nums; }
    .ep-em { font-weight: 600; }
    .ep-note { font-size: 10.5px; margin-top: 3px; word-break: break-word; }
    .ep-sec-title { font-size: 10.5px; font-weight: 600; margin-bottom: 3px; text-transform: uppercase; }
    .ep-bills { width: 100%; border-collapse: collapse; table-layout: fixed; }
    .ep-bill-head { font-size: 10.5px; font-weight: 600; padding-top: 3px; word-break: break-word; }
    .ep-tag { font-weight: 400; font-size: 9.5px; }
    .ep-bill-vals td { font-size: 10px; padding-bottom: 3px; border-bottom: 1px dotted #666; font-variant-numeric: tabular-nums; }
    .ep-muted { font-size: 10.5px; padding: 3px 0; }
    .ep-total-row td { font-size: 13px; font-weight: 600; border-top: 1px solid #000; border-bottom: 1px solid #000; padding: 3px 0; }
    .ep-words { font-size: 10px; margin-top: 4px; word-break: break-word; }
    .ep-sig-wrap { margin-top: 10px; font-size: 10.5px; }
    .ep-sig-line { margin-top: 7px; }
  `;

  return {
    bodyHtml,
    pageCss: `size: 76mm auto; margin: 0;`,
    extraCss,
    previewWidthMm: contentMm,
  };
}

function buildSheetHtmlAndCss(
  pv: PaymentVoucher,
  header: ResolvedVoucherBranchHeader,
  format: 'A4' | 'A5'
): { bodyHtml: string; pageCss: string; extraCss: string } {
  const isA4 = format === 'A4';
  const { prevBal, remBal, totalDisc } = resolveSupplierBalances(pv);
  const payTypeLabel = inferVoucherPayType(pv).toUpperCase();
  const cleared = pv.clearedInvoices || [];
  const clearedCount = cleared.filter((c) => Number(c.remainingAfter || 0) <= 0.005).length;
  const partialCount = cleared.length - clearedCount;

  const rowsHtml =
    cleared.length > 0
      ? cleared
          .map((inv, idx) => {
            const isPaid = Number(inv.remainingAfter || 0) <= 0.005;
            const statusText = isPaid ? 'CLEARED / PAID' : 'PARTIALLY PAID';
            return `
              <tr>
                <td class="sh-c">${idx + 1}</td>
                <td class="sh-mono">
                  <div>${escapeHtml(inv.refNo)}</div>
                  ${inv.supplierBillNumber && inv.supplierBillNumber !== inv.refNo ? `<div class="sh-small">Supp Bill: ${escapeHtml(inv.supplierBillNumber)}</div>` : ''}
                </td>
                <td class="sh-mono">${escapeHtml(formatDmy(inv.date))}</td>
                <td class="sh-r sh-mono">${formatNum(inv.invoiceAmount)}</td>
                <td class="sh-r sh-mono">${formatNum(inv.paidBefore)}</td>
                <td class="sh-r sh-mono sh-em">${formatNum(inv.clearingAmt)}</td>
                ${totalDisc > 0 ? `<td class="sh-r sh-mono">${formatNum(inv.discount)}</td>` : ''}
                <td class="sh-r sh-mono">${formatNum(inv.remainingAfter)}</td>
                <td class="sh-c"><span class="sh-badge ${isPaid ? 'sh-badge-paid' : 'sh-badge-part'}">${statusText}</span></td>
              </tr>
            `;
          })
          .join('')
      : `
          <tr>
            <td colspan="${totalDisc > 0 ? 9 : 8}" class="sh-c sh-empty">
              ${
                pv.isAdvancePv
                  ? 'Advance Payment (On-Account — No Specific Purchase Bill Allocated)'
                  : pv.purchaseReference
                  ? `Against Reference: ${escapeHtml(pv.purchaseReference)}`
                  : 'On-Account Supplier Settlement'
              }
            </td>
          </tr>
        `;

  const commonHeader = resolveCommonPrintHeaderData(pv.branchId, {
    shopNameEn: header.shopName,
    shopNameAr: header.shopNameAr,
    branchTitle: header.branchName,
    address: header.address,
    phone: header.phone,
    crNumber: header.taxInfo,
  });
  const commonHeaderHtml = renderCommonPrintHeaderHtml(commonHeader, {
    layout: isA4 ? 'a4' : 'a5',
    documentTitle: 'SUPPLIER PAYMENT VOUCHER',
    rightMetaHtml: `<div style="margin-top: 4px;"><span class="sh-status-pill">${escapeHtml((pv.status || 'posted').toUpperCase())}</span></div>`,
  });

  const bodyHtml = `
    <div class="sh-doc">
      ${commonHeaderHtml}

      <table class="sh-meta-grid">
        <tr>
          <td class="sh-mk">Voucher No.:</td>
          <td class="sh-mv sh-mono sh-em">${escapeHtml(pv.pvNumber)}</td>
          <td class="sh-mk">Payment Date:</td>
          <td class="sh-mv sh-mono sh-em">${escapeHtml(formatDmy(pv.date))}</td>
        </tr>
        <tr>
          <td class="sh-mk">Paid To (Supplier):</td>
          <td class="sh-mv sh-em">${escapeHtml(pv.supplierName)}</td>
          <td class="sh-mk">Payment Mode:</td>
          <td class="sh-mv">${escapeHtml(payTypeLabel)} — ${escapeHtml(pv.cashOrBankAccount)}</td>
        </tr>
        <tr>
          <td class="sh-mk">Branch:</td>
          <td class="sh-mv">${escapeHtml(header.branchName)}${header.branchCode ? ` (${escapeHtml(header.branchCode)})` : ''}</td>
          <td class="sh-mk">Ref / MPV No.:</td>
          <td class="sh-mv sh-mono">${escapeHtml(pv.mpvNo || pv.transactionReference || '-')}</td>
        </tr>
        <tr>
          <td class="sh-mk">Narration / Being For:</td>
          <td class="sh-mv" colspan="3">${escapeHtml(pv.beingFor || pv.remarks || 'Supplier Bill Settlement')}</td>
        </tr>
      </table>

      <div class="sh-section-head">
        <span>BILL-BY-BILL SETTLEMENT DETAILS</span>
        <span class="sh-small">${
          cleared.length > 0
            ? `${cleared.length} Bill(s) — ${clearedCount} Cleared, ${partialCount} Partially Paid`
            : pv.isAdvancePv
            ? 'Advance Payment'
            : 'On-Account'
        }</span>
      </div>

      <table class="sh-table">
        <thead>
          <tr>
            <th class="sh-c">#</th>
            <th>Bill No.</th>
            <th>Bill Date</th>
            <th class="sh-r">Original Amt</th>
            <th class="sh-r">Already Paid</th>
            <th class="sh-r">Paid Now</th>
            ${totalDisc > 0 ? `<th class="sh-r">Discount</th>` : ''}
            <th class="sh-r">Remaining Due</th>
            <th class="sh-c">Status</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      <div class="sh-summary-box">
        <div class="sh-sum-row">
          <span>Previous Supplier Balance (${escapeHtml(header.branchName)}):</span>
          <span class="sh-mono">QAR ${formatNum(prevBal)}</span>
        </div>
        ${
          totalDisc > 0
            ? `<div class="sh-sum-row"><span>Settlement Discount:</span><span class="sh-mono">QAR ${formatNum(totalDisc)}</span></div>`
            : ''
        }
        <div class="sh-sum-row sh-sum-total">
          <span>Total Paid Amount:</span>
          <span class="sh-mono">QAR ${formatNum(pv.amount)}</span>
        </div>
        <div class="sh-words">
          Amount in Words (QAR): <span class="sh-em">${escapeHtml(amountToQarWords(pv.amount))}</span>
        </div>
        <div class="sh-sum-row sh-sum-rem">
          <span>Remaining Supplier Balance After Payment:</span>
          <span class="sh-mono">QAR ${formatNum(remBal)}</span>
        </div>
      </div>

      ${
        pv.lastEditedBy
          ? `<div class="sh-audit-note">Admin Modified By: ${escapeHtml(pv.lastEditedBy)}${pv.lastEditReason ? ` — Reason: ${escapeHtml(pv.lastEditReason)}` : ''}</div>`
          : ''
      }

      <div class="sh-sigs">
        <div class="sh-sig-col">
          <div class="sh-sig-line"></div>
          <div class="sh-sig-label">Prepared By (${escapeHtml(pv.preparedBy || pv.createdBy)})</div>
        </div>
        <div class="sh-sig-col">
          <div class="sh-sig-line"></div>
          <div class="sh-sig-label">Authorized Signatory</div>
        </div>
        <div class="sh-sig-col">
          <div class="sh-sig-line"></div>
          <div class="sh-sig-label">Supplier / Receiver Signature</div>
        </div>
      </div>
    </div>
  `;

  const extraCss = `
    * { box-sizing: border-box; }
    html, body {
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      color: #000000 !important;
      font-family: Verdana, Tahoma, Arial, sans-serif !important;
      font-size: ${isA4 ? '12px' : '10.5px'} !important;
      font-weight: 400 !important;
      line-height: 1.4 !important;
    }
    .sh-doc {
      width: 100%;
      border: 1px solid #000;
      padding: ${isA4 ? '14px 16px' : '10px 12px'};
      background: #ffffff;
    }
    .sh-header {
      text-align: center;
      border-bottom: 1.5px solid #000;
      padding-bottom: 8px;
      margin-bottom: 10px;
    }
    .sh-shop { font-size: ${isA4 ? '18px' : '15px'}; font-weight: 700; letter-spacing: 0.4px; }
    .sh-shop-ar { font-size: ${isA4 ? '14px' : '12px'}; margin-top: 2px; }
    .sh-branch-line { font-size: ${isA4 ? '12px' : '10.5px'}; font-weight: 600; margin-top: 2px; }
    .sh-sub { font-size: ${isA4 ? '11px' : '9.5px'}; color: #222; margin-top: 2px; }
    .sh-title-bar {
      margin-top: 8px;
      padding-top: 6px;
      border-top: 1px solid #888;
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 10px;
      font-size: ${isA4 ? '13.5px' : '11.5px'};
      font-weight: 700;
      letter-spacing: 0.8px;
    }
    .sh-status-pill {
      border: 1px solid #000;
      padding: 1px 6px;
      font-size: ${isA4 ? '10px' : '9px'};
      font-weight: 700;
    }
    .sh-meta-grid {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 10px;
    }
    .sh-meta-grid td {
      padding: 3px 5px;
      border: 1px solid #ccc;
      vertical-align: top;
      word-break: break-word;
    }
    .sh-mk { width: 17%; color: #333; background: #f8fafc; font-weight: 600; }
    .sh-mv { width: 33%; color: #000; }
    .sh-section-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-weight: 700;
      font-size: ${isA4 ? '11.5px' : '10px'};
      margin-bottom: 5px;
      letter-spacing: 0.3px;
    }
    .sh-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 10px;
    }
    .sh-table th, .sh-table td {
      border: 1px solid #000;
      padding: ${isA4 ? '5px 6px' : '3.5px 4px'};
      vertical-align: middle;
      word-break: break-word;
    }
    .sh-table th { background: #f1f5f9; font-weight: 700; text-align: left; }
    .sh-r { text-align: right !important; }
    .sh-c { text-align: center !important; }
    .sh-mono { font-family: Verdana, Tahoma, Arial, sans-serif !important; font-variant-numeric: tabular-nums; }
    .sh-em { font-weight: 700; }
    .sh-small { font-size: ${isA4 ? '10px' : '9px'}; color: #444; font-weight: 400; }
    .sh-badge {
      display: inline-block;
      border: 1px solid #000;
      padding: 1px 4px;
      font-size: ${isA4 ? '9.5px' : '8.5px'};
      font-weight: 700;
      white-space: nowrap;
    }
    .sh-badge-paid { background: #f0fdf4; }
    .sh-badge-part { background: #fffbeb; }
    .sh-empty { padding: 10px; color: #444; }
    .sh-summary-box {
      border: 1px solid #000;
      padding: ${isA4 ? '8px 10px' : '6px 8px'};
      margin-bottom: 10px;
    }
    .sh-sum-row {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      padding: 2px 0;
    }
    .sh-sum-total {
      border-top: 1px solid #000;
      border-bottom: 1px solid #000;
      padding: 5px 0;
      margin: 4px 0;
      font-size: ${isA4 ? '14px' : '12px'};
      font-weight: 700;
    }
    .sh-sum-rem {
      border-top: 1px dashed #666;
      padding-top: 4px;
      margin-top: 4px;
      font-weight: 700;
    }
    .sh-words { font-size: ${isA4 ? '11px' : '9.5px'}; padding: 2px 0; }
    .sh-audit-note { font-size: 9.5px; color: #444; margin-bottom: 8px; }
    .sh-sigs {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: ${isA4 ? '24px' : '14px'};
      padding-top: ${isA4 ? '34px' : '22px'};
    }
    .sh-sig-col { text-align: center; }
    .sh-sig-line { border-bottom: 1px solid #000; height: 14px; }
    .sh-sig-label { font-size: ${isA4 ? '10.5px' : '9.5px'}; font-weight: 600; padding-top: 4px; }
  `;

  return {
    bodyHtml,
    pageCss: isA4 ? 'size: A4 portrait; margin: 10mm;' : 'size: A5 portrait; margin: 7mm;',
    extraCss,
  };
}

export const PaymentVoucherPrintModal: React.FC<PaymentVoucherPrintModalProps> = ({ voucher, onClose }) => {
  const [format, setFormat] = useState<VoucherPrintFormat>('A4');
  const { adjustment: globalAdjustment } = useGlobalReceiptPrintAdjustment();

  const header = useMemo(() => resolveVoucherBranchHeader(voucher), [voucher]);
  const epsonMetrics = useMemo(
    () => computeReceiptPrintMetrics(76, globalAdjustment),
    [globalAdjustment]
  );

  const builtDoc = useMemo(() => {
    if (format === 'EPSON_76MM') {
      return buildEpson76mmHtmlAndCss(voucher, header, epsonMetrics);
    }
    return buildSheetHtmlAndCss(voucher, header, format);
  }, [format, voucher, header, epsonMetrics]);

  const handlePrintNow = () => {
    printHtmlInHiddenIframe(builtDoc.bodyHtml, {
      title: `Payment Voucher ${voucher.pvNumber} — ${header.branchName}`,
      pageCss: builtDoc.pageCss,
      extraCss: builtDoc.extraCss,
      dir: 'ltr',
    });
  };

  const previewHtmlDoc = useMemo(
    () => `<!doctype html><html><head><meta charset="utf-8" /><style>${builtDoc.extraCss}</style></head><body>${builtDoc.bodyHtml}</body></html>`,
    [builtDoc]
  );

  const modalContent = (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-2 sm:p-4">
      <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-xl max-w-5xl w-full h-[95vh] max-h-[95vh] flex flex-col shadow-2xl border border-slate-300 dark:border-slate-700 overflow-hidden">
        {/* Compact Modal Header */}
        <div className="shrink-0 px-4 py-2.5 bg-slate-100 dark:bg-slate-800 border-b border-slate-300 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Printer className="w-4 h-4 text-cyan-700 dark:text-cyan-400 shrink-0" />
            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
              Payment Voucher Print — <span className="font-mono">{voucher.pvNumber}</span>
              <span className="ms-2 font-normal text-slate-500 dark:text-slate-400">
                ({header.branchName})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Format Switcher: A4 / Epson TM-U220 76mm / A5 */}
            <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setFormat('A4')}
                className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition-colors ${
                  format === 'A4'
                    ? 'bg-cyan-700 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <FileText className="w-3 h-3" /> A4 Sheet
              </button>
              <button
                type="button"
                onClick={() => setFormat('EPSON_76MM')}
                className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition-colors ${
                  format === 'EPSON_76MM'
                    ? 'bg-cyan-700 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Receipt className="w-3 h-3" /> Epson TM-U220 (76mm)
              </button>
              <button
                type="button"
                onClick={() => setFormat('A5')}
                className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition-colors ${
                  format === 'A5'
                    ? 'bg-cyan-700 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                A5
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrintNow}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" /> Print {format === 'EPSON_76MM' ? 'Epson 76mm' : format}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close print preview"
              className="p-1.5 rounded-lg bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:text-rose-600"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Isolated Preview Surface */}
        <div className="flex-1 min-h-0 overflow-auto bg-slate-200 dark:bg-slate-950 p-4 flex justify-center items-start">
          <iframe
            title={`Print Preview ${voucher.pvNumber}`}
            srcDoc={previewHtmlDoc}
            className="bg-white shadow-lg border border-slate-300 rounded"
            style={{
              width: format === 'EPSON_76MM' ? '300px' : format === 'A5' ? '560px' : '760px',
              minHeight: format === 'EPSON_76MM' ? '480px' : '640px',
              height: format === 'EPSON_76MM' ? '540px' : '720px',
            }}
          />
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
