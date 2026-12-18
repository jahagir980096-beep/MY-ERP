import React, { useState, useEffect, useMemo, useRef } from 'react';
import { RotateCcw, PackageCheck, ShieldAlert, CheckCircle2, X, ArrowLeft, Printer, Barcode } from 'lucide-react';
import {
  EmployeeUser,
  TransactionType,
  PaymentMethod,
  PurchaseReturnStatus,
} from '../types/erp';
import { erpStore } from '../services/erpStore';
import { isReadOnlySupervisor } from '../services/security';
import { getQatarTodayYmd, getQatarYear } from '../utils/qatarDate';
import { useLanguage } from '../i18n/LanguageContext';
import { InvoiceModal } from './InvoiceModal';
import { useCancelGuard } from '../hooks/useCancelGuard';
import { useListFocusScrollRestore } from '../hooks/useListFocusScrollRestore';
import { buildBranchViewKey } from '../utils/viewStateRegistry';

interface ReturnsViewProps {
  currentUser: EmployeeUser;
  initialMode?: 'sales' | 'purchase';
  onBack?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

export const ReturnsView: React.FC<ReturnsViewProps> = ({ currentUser, initialMode = 'sales', onBack, onDirtyChange }) => {
  const { t, dir, isRtl } = useLanguage();
  const isReadOnly = isReadOnlySupervisor(currentUser.role);
  const [, setStoreVer] = useState(0);
  useEffect(() => erpStore.subscribe(() => setStoreVer((v) => v + 1)), []);

  const activeBranchId = erpStore.activeBranchId === 'ALL' ? erpStore.getDefaultBranchId(currentUser.branchId) : erpStore.activeBranchId;

  const [mode, setMode] = useState<'sales' | 'purchase'>(initialMode);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isSubmittingSalesReturn, setIsSubmittingSalesReturn] = useState(false);
  const [printModalDoc, setPrintModalDoc] = useState<{
    type: 'sales_return' | 'purchase_return';
    invoice: any;
  } | null>(null);

  // Sales Return Form
  const [saleInvId, setSaleInvId] = useState('');
  const [saleScanInput, setSaleScanInput] = useState('');
  const [srCondition, setSrCondition] = useState<'good_restock' | 'damaged' | 'faulty'>('good_restock');
  const [srRefundMethod, setSrRefundMethod] = useState<PaymentMethod>('cash');
  const [srCreditNote, setSrCreditNote] = useState(false);
  const [srReason, setSrReason] = useState('');
  const [srAmountOverride, setSrAmountOverride] = useState('');
  const [srLineQtys, setSrLineQtys] = useState<Record<number, number>>({});

  // Purchase Return Form
  const [purInvId, setPurInvId] = useState('');
  const [purScanInput, setPurScanInput] = useState('');
  const [prStatus, setPrStatus] = useState<PurchaseReturnStatus>('Received');
  const [prAdjustSupplier, setPrAdjustSupplier] = useState(true);
  const [prReason, setPrReason] = useState('');
  const [prAmountOverride, setPrAmountOverride] = useState('');
  const [prCashReceived, setPrCashReceived] = useState('0');

  const scopedSales = erpStore.filterByBranch(erpStore.sales).filter((s) => s.status === 'posted');
  const scopedPurchases = erpStore.filterByBranch(erpStore.purchases).filter((p) => p.status === 'posted');
  const scopedSalesReturns = erpStore.filterByBranch(erpStore.salesReturns);
  const scopedPurchaseReturns = erpStore.filterByBranch(erpStore.purchaseReturns);

  const { confirmCancel } = useCancelGuard();
  const isReturnsDirty =
    mode === 'sales'
      ? Boolean(saleInvId || saleScanInput.trim() || srReason.trim() || srAmountOverride.trim() || srCreditNote)
      : Boolean(
          purInvId ||
            purScanInput.trim() ||
            prReason.trim() ||
            prAmountOverride.trim() ||
            Number(prCashReceived || 0) > 0
        );

  useEffect(() => {
    onDirtyChange?.(isReturnsDirty);
    return () => onDirtyChange?.(false);
  }, [isReturnsDirty, onDirtyChange]);

  const handleGuardedBack = () => {
    if (!onBack) return;
    confirmCancel(isReturnsDirty, onBack);
  };

  const salesReturnsScrollRef = useRef<HTMLDivElement>(null);
  const purchaseReturnsScrollRef = useRef<HTMLDivElement>(null);

  const {
    selectedKey: selectedSalesReturnId,
    captureItemPosition: captureSalesReturnPosition,
    handleContainerScroll: handleSalesReturnsScroll,
    handleListKeyDown: handleSalesReturnsKeyDown,
  } = useListFocusScrollRestore({
    viewKey: buildBranchViewKey(activeBranchId, 'sales_returns_register'),
    items: scopedSalesReturns,
    getItemKey: (r) => r.id,
    containerRef: salesReturnsScrollRef,
    isOverlayOpen: mode !== 'sales' || Boolean(printModalDoc),
    onActivateItem: (r) => setPrintModalDoc({ type: 'sales_return', invoice: r }),
  });

  const {
    selectedKey: selectedPurchaseReturnId,
    captureItemPosition: capturePurchaseReturnPosition,
    handleContainerScroll: handlePurchaseReturnsScroll,
    handleListKeyDown: handlePurchaseReturnsKeyDown,
  } = useListFocusScrollRestore({
    viewKey: buildBranchViewKey(activeBranchId, 'purchase_returns_register'),
    items: scopedPurchaseReturns,
    getItemKey: (r) => r.id,
    containerRef: purchaseReturnsScrollRef,
    isOverlayOpen: mode !== 'purchase' || Boolean(printModalDoc),
    onActivateItem: (r) => setPrintModalDoc({ type: 'purchase_return', invoice: r }),
  });

  const selectedSale = scopedSales.find((s) => s.id === saleInvId);
  const selectedPurchase = scopedPurchases.find((p) => p.id === purInvId);

  const selectedSaleSummary = useMemo(
    () => (selectedSale ? erpStore.getReturnedQtySummaryForSale(selectedSale) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedSale, scopedSalesReturns.length]
  );

  useEffect(() => {
    if (!selectedSale || !selectedSaleSummary) {
      setSrLineQtys({});
      return;
    }
    const next: Record<number, number> = {};
    selectedSale.items.forEach((_, idx) => {
      next[idx] = selectedSaleSummary.lineRemainingQty[idx] ?? 0;
    });
    setSrLineQtys(next);
  }, [selectedSale?.id]);

  const computedSelectedReturnRefund = useMemo(() => {
    if (!selectedSale || !selectedSaleSummary) return 0;
    const lineGrossTotal = selectedSale.items.reduce(
      (sum, it) => sum + Math.max(0, Number(it.total || it.unitPrice * it.quantity || 0)),
      0
    );
    const isReturningAllRemainingOriginal =
      selectedSaleSummary.totalReturnedQty === 0 &&
      selectedSale.items.every((it, idx) => Number(srLineQtys[idx] || 0) === Math.max(0, Number(it.quantity) || 0));
    if (isReturningAllRemainingOriginal) {
      return Number(selectedSale.grandTotal.toFixed(2));
    }
    const selectedGross = selectedSale.items.reduce((sum, it, idx) => {
      const q = Math.max(0, Math.min(Number(srLineQtys[idx] || 0), selectedSaleSummary.lineRemainingQty[idx] ?? 0));
      if (q <= 0) return sum;
      const lineQty = Math.max(1, Number(it.quantity) || 1);
      const effectiveUnit = Number(it.total || 0) > 0 ? Number(it.total) / lineQty : Number(it.unitPrice || 0);
      return sum + effectiveUnit * q;
    }, 0);
    if (lineGrossTotal > 0 && selectedSale.grandTotal > 0 && Math.abs(lineGrossTotal - selectedSale.grandTotal) > 0.01) {
      return Number(((selectedGross / lineGrossTotal) * selectedSale.grandTotal).toFixed(2));
    }
    return Number(selectedGross.toFixed(2));
  }, [selectedSale, selectedSaleSummary, srLineQtys]);

  const totalSelectedReturnQty = useMemo(() => {
    if (!selectedSale || !selectedSaleSummary) return 0;
    return selectedSale.items.reduce(
      (sum, _, idx) => sum + Math.max(0, Math.min(Number(srLineQtys[idx] || 0), selectedSaleSummary.lineRemainingQty[idx] ?? 0)),
      0
    );
  }, [selectedSale, selectedSaleSummary, srLineQtys]);

  const handleSubmitSalesReturn = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingSalesReturn) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    if (isReadOnly) { setErrorMsg('Supervisor is strictly Read-Only.'); return; }
    if (!selectedSale || !selectedSaleSummary) { setErrorMsg('Please select an original Sales Invoice.'); return; }
    if (selectedSaleSummary.isFullyReturned) {
      setErrorMsg(`Invoice ${selectedSale.invoiceNumber} has already been fully returned.`);
      return;
    }
    if (!srReason.trim()) { setErrorMsg('Return reason is required.'); return; }

    const itemsToReturn = selectedSale.items
      .map((it, idx) => {
        const rem = selectedSaleSummary.lineRemainingQty[idx] ?? 0;
        const reqQty = Math.max(0, Math.min(Number(srLineQtys[idx] || 0), rem));
        if (reqQty <= 0) return null;
        const resolvedBarcode = erpStore.resolveBarcodeForLineItem(it, selectedSale.branchId || activeBranchId);
        const origQty = Math.max(1, Number(it.quantity) || 1);
        const effectiveUnit = Number(it.total || 0) > 0 ? Number(it.total) / origQty : Number(it.unitPrice || 0);
        return {
          ...it,
          barcode: resolvedBarcode || it.barcode || undefined,
          quantity: reqQty,
          total: Number((effectiveUnit * reqQty).toFixed(2)),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (itemsToReturn.length === 0) {
      setErrorMsg('Please enter return quantity (> 0) for at least one item.');
      return;
    }

    setIsSubmittingSalesReturn(true);
    try {
      const ret = erpStore.recordSalesReturn(
        {
          branchId: selectedSale.branchId || activeBranchId,
          returnNumber: `SRET-${getQatarYear()}-${String(erpStore.salesReturns.length + 1).padStart(4, '0')}`,
          originalInvoiceNumber: selectedSale.invoiceNumber,
          originalInvoiceId: selectedSale.id,
          returnDate: getQatarTodayYmd(),
          type: selectedSale.type === 'no_stock_service' ? 'service' : selectedSale.type,
          customerId: selectedSale.customerId,
          customerName: selectedSale.customerName,
          customerPhone: selectedSale.customerPhone,
          items: itemsToReturn,
          totalRefund: srAmountOverride ? Number(srAmountOverride) : computedSelectedReturnRefund,
          refundMethod: srRefundMethod,
          creditNoteIssued: srCreditNote,
          reason: srReason,
          condition: srCondition,
          processedBy: currentUser.name,
        },
        currentUser.name,
        currentUser.role
      );
      setSuccessMsg(`Sales Return ${ret.returnNumber} processed (${srCondition === 'good_restock' ? 'Restocked to Branch Inventory' : 'Damaged/Faulty Log'}).`);
      setSaleInvId('');
      setSrLineQtys({});
      setSrReason('');
      setSrAmountOverride('');
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setIsSubmittingSalesReturn(false);
    }
  };

  const handleSubmitPurchaseReturn = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (isReadOnly) { setErrorMsg('Supervisor is strictly Read-Only.'); return; }
    if (!selectedPurchase) { setErrorMsg('Please select an original Purchase Invoice.'); return; }
    if (!prReason.trim()) { setErrorMsg('Return reason is required.'); return; }

    try {
      const ret = erpStore.recordPurchaseReturn(
        {
          branchId: activeBranchId,
          returnNumber: `PRET-${getQatarYear()}-${String(erpStore.purchaseReturns.length + 1).padStart(4, '0')}`,
          originalPurchaseNumber: selectedPurchase.invoiceNumber,
          originalPurchaseId: selectedPurchase.id,
          returnDate: getQatarTodayYmd(),
          type: selectedPurchase.type === 'no_stock_service' ? 'service' : selectedPurchase.type,
          supplierId: selectedPurchase.partyId,
          supplierName: selectedPurchase.partyName,
          items: selectedPurchase.items,
          returnAmount: prAmountOverride ? Number(prAmountOverride) : selectedPurchase.totalAmount,
          cashReceivedAmount: prStatus === 'Received' || prStatus === 'Defective' ? Number(prCashReceived || 0) : 0,
          status: prStatus,
          reason: prReason,
          supplierBalanceAdjusted: prAdjustSupplier,
          processedBy: currentUser.name,
        },
        currentUser.name,
        currentUser.role
      );
      setSuccessMsg(
        `Purchase Return ${ret.returnNumber} recorded [${ret.status}]. ${
          ret.status === 'Not Received' || ret.status === 'Pending Supplier Confirmation'
            ? 'Stock remained untouched as required by Not Received protection rule.'
            : 'Stock updated.'
        }`
      );
      setPurInvId('');
      setPrReason('');
      setPrAmountOverride('');
      setPrCashReceived('0');
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div className="space-y-5" dir={dir}>
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            {onBack && (
              <button
                type="button"
                onClick={handleGuardedBack}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold border border-slate-300 dark:border-slate-700 transition"
              >
                <ArrowLeft className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} /> {t('Back')}
              </button>
            )}
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-amber-500 dark:text-amber-400" />
              {mode === 'sales' ? t('Sales Returns & Credit Notes') : t('Purchase Returns (Supplier Return Tracking)')}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t('Strict Stock Rules: Sales Return Condition Check • Purchase Return "Not Received" never alters inventory')}
          </p>
        </div>

        <div className="flex bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
          <button
            onClick={() => setMode('sales')}
            className={`px-3 py-1.5 rounded-lg font-bold transition ${mode === 'sales' ? 'bg-cyan-600 text-white shadow' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
          >
            {t('Sales Returns')} ({scopedSalesReturns.length})
          </button>
          <button
            onClick={() => setMode('purchase')}
            className={`px-3 py-1.5 rounded-lg font-bold transition ${mode === 'purchase' ? 'bg-amber-600 text-white shadow' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
          >
            {t('Purchase Returns')} ({erpStore.filterByBranch(erpStore.purchaseReturns).length})
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-200 text-xs flex justify-between">
          <span>{errorMsg}</span>
          <button onClick={() => setErrorMsg(null)}><X className="w-4 h-4" /></button>
        </div>
      )}
      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-200 text-xs flex justify-between">
          <span>{successMsg}</span>
          <button onClick={() => setSuccessMsg(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {mode === 'sales' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleSubmitSalesReturn} className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t('Record Sales Return')}</h3>
            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Scan Barcode / IMEI / Invoice # + Enter')}</label>
              <div className="relative">
                <Barcode className="w-3.5 h-3.5 text-cyan-600 absolute start-2.5 top-2.5" />
                <input
                  type="text"
                  value={saleScanInput}
                  onChange={(e) => setSaleScanInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && saleScanInput.trim()) {
                      e.preventDefault();
                      const q = saleScanInput.trim().toLowerCase();
                      const resolved = erpStore.resolveBarcodeScan(saleScanInput.trim(), activeBranchId, 'all', { includeZeroStock: true });
                      const hit = scopedSales.find((s) =>
                        s.invoiceNumber.toLowerCase() === q ||
                        s.items.some((it) => {
                          const bc = erpStore.resolveBarcodeForLineItem(it, s.branchId || activeBranchId).toLowerCase();
                          return (
                            bc === q ||
                            (it.barcode || '').toLowerCase() === q ||
                            (it.batchBarcode || '').toLowerCase() === q ||
                            (it.productCode || '').toLowerCase() === q ||
                            (it.imei1 || '').toLowerCase() === q ||
                            (resolved && it.itemId === resolved.product.id)
                          );
                        })
                      );
                      if (hit) {
                        setSaleInvId(hit.id);
                        setErrorMsg(null);
                        setSuccessMsg(`Matched Sale ${hit.invoiceNumber} (${hit.customerName}) for "${saleScanInput.trim()}".`);
                        setSaleScanInput('');
                      } else {
                        setErrorMsg(`No posted sales invoice matched "${saleScanInput.trim()}".`);
                      }
                    }
                  }}
                  placeholder={t('Scan product barcode, batch barcode, IMEI or invoice #...')}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-cyan-300 dark:border-cyan-700 rounded-xl ps-8 pe-3 py-2 text-base md:text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Original Sales Invoice')} *</label>
              <select
                value={saleInvId}
                onChange={(e) => setSaleInvId(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 text-base md:text-xs text-slate-900 dark:text-white"
              >
                <option value="">-- {t('Select Sales Invoice')} --</option>
                {scopedSales.map((s) => {
                  const sum = erpStore.getReturnedQtySummaryForSale(s);
                  const suffix = sum.isFullyReturned
                    ? ` [${t('Fully Returned')}]`
                    : sum.isPartiallyReturned
                    ? ` [${t('Partial Return')}: ${sum.totalReturnedQty}/${sum.totalSoldQty}]`
                    : '';
                  return (
                    <option key={s.id} value={s.id} disabled={sum.isFullyReturned}>
                      {s.invoiceNumber} — {s.customerName} (QAR {s.grandTotal}){suffix}
                    </option>
                  );
                })}
              </select>
            </div>
            {selectedSale && selectedSale.items.length > 0 && selectedSaleSummary && (
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 max-h-48 overflow-y-auto">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500">
                  <span>{t('Invoice Items & Batches')}</span>
                  <span>{t('Return Qty')}</span>
                </div>
                {selectedSale.items.map((it, idx) => {
                  const bc = erpStore.resolveBarcodeForLineItem(it, selectedSale.branchId || activeBranchId);
                  const alreadyRet = selectedSaleSummary.lineReturnedQty[idx] || 0;
                  const remQty = selectedSaleSummary.lineRemainingQty[idx] ?? 0;
                  const curReturnQty = srLineQtys[idx] ?? 0;
                  return (
                    <div key={idx} className="flex items-start justify-between gap-2 text-[11px] border-t first:border-t-0 border-slate-200/70 dark:border-slate-800/70 pt-1.5 first:pt-0">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {it.nameEn}{it.color ? ` (${it.color})` : ''}{it.batchNumber ? ` · ${it.batchNumber}` : ''}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          {bc && (
                            <span className="text-cyan-700 dark:text-cyan-300 font-semibold ltr-keep">
                              BC: {bc}
                            </span>
                          )}
                          {it.imei1 && (
                            <span className="text-amber-700 dark:text-amber-300 ltr-keep">
                              IMEI: {it.imei1}
                            </span>
                          )}
                          {it.warranty && (
                            <span className="text-slate-500 dark:text-slate-400">
                              {t('Warranty')}: {it.warranty}
                            </span>
                          )}
                          <span className="ltr-keep">
                            {t('Sold')}: {it.quantity}× {it.unitPrice.toFixed(2)}
                          </span>
                          {alreadyRet > 0 && (
                            <span className="text-rose-600 dark:text-rose-400 font-semibold ltr-keep">
                              {t('Returned')}: {alreadyRet}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          type="number"
                          dir="ltr"
                          min={0}
                          max={remQty}
                          disabled={remQty <= 0}
                          value={curReturnQty}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(remQty, Math.floor(Number(e.target.value) || 0)));
                            setSrLineQtys((prev) => ({ ...prev, [idx]: val }));
                          }}
                          className="w-14 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-1.5 py-1 text-center font-mono text-xs text-slate-900 dark:text-white disabled:opacity-40"
                          title={`${t('Max returnable')}: ${remQty}`}
                        />
                        <span className="text-[10px] font-mono text-slate-400 ltr-keep">/{remQty}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Item Condition')}</label>
                <select
                  value={srCondition}
                  onChange={(e) => setSrCondition(e.target.value as any)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 text-base md:text-xs text-slate-900 dark:text-white"
                >
                  <option value="good_restock">{t('Good Condition (Restock)')}</option>
                  <option value="damaged">{t('Damaged (Do Not Restock)')}</option>
                  <option value="faulty">{t('Faulty (Do Not Restock)')}</option>
                </select>
              </div>
              <div>
                <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Refund Method')}</label>
                <select
                  value={srRefundMethod}
                  onChange={(e) => setSrRefundMethod(e.target.value as PaymentMethod)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 text-base md:text-xs text-slate-900 dark:text-white"
                >
                  <option value="cash">{t('Cash Refund')}</option>
                  <option value="bank_transfer">{t('Bank Refund')}</option>
                  <option value="card">{t('Card Reversal')}</option>
                </select>
              </div>
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Refund Amount (QAR)')}</label>
              <input
                type="number"
                dir="ltr"
                value={srAmountOverride}
                onChange={(e) => setSrAmountOverride(e.target.value)}
                placeholder={selectedSale ? String(computedSelectedReturnRefund.toFixed(2)) : '0.00'}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 text-base md:text-xs text-slate-900 dark:text-white font-mono"
              />
            </div>
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
              <input type="checkbox" checked={srCreditNote} onChange={(e) => setSrCreditNote(e.target.checked)} className="rounded accent-cyan-600" />
              {t('Issue Customer Credit Note instead of cash payout')}
            </label>
            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Reason')} *</label>
              <input
                type="text"
                value={srReason}
                onChange={(e) => setSrReason(e.target.value)}
                placeholder={t('Customer return reason...')}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 text-base md:text-xs text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={isReadOnly || isSubmittingSalesReturn || (Boolean(selectedSale) && totalSelectedReturnQty <= 0)}
              className="w-full py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl font-bold disabled:opacity-50"
            >
              {t('Process Sales Return')}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">{t('Sales Return Register')}</h3>
            <div
              ref={salesReturnsScrollRef}
              onScroll={handleSalesReturnsScroll}
              onKeyDown={handleSalesReturnsKeyDown}
              className="overflow-x-auto"
            >
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 uppercase font-bold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-2.5">{t('Return #')}</th>
                    <th className="p-2.5">{t('Date')}</th>
                    <th className="p-2.5">{t('Orig Inv')}</th>
                    <th className="p-2.5">{t('Customer')}</th>
                    <th className="p-2.5">{t('Items & Barcode')}</th>
                    <th className="p-2.5">{t('Condition')}</th>
                    <th className="p-2.5 text-end">{t('Refund (QAR)')}</th>
                    <th className="p-2.5 text-end">{t('Print')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {scopedSalesReturns.map((r) => {
                    const isSelectedRow = selectedSalesReturnId === r.id;
                    return (
                    <tr
                      key={r.id}
                      data-erp-row-key={r.id}
                      tabIndex={isSelectedRow ? 0 : -1}
                      onClick={() => captureSalesReturnPosition(r.id)}
                      className={`outline-none cursor-pointer ${
                        isSelectedRow
                          ? 'bg-cyan-50/90 dark:bg-cyan-950/40 ring-1 ring-inset ring-cyan-500/50'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="p-2.5 font-mono text-slate-900 dark:text-white font-bold ltr-keep whitespace-nowrap">{r.returnNumber}</td>
                      <td className="p-2.5 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap ltr-keep">{r.returnDate || '-'}</td>
                      <td className="p-2.5 font-mono text-cyan-600 dark:text-cyan-400 ltr-keep whitespace-nowrap">{r.originalInvoiceNumber}</td>
                      <td className="p-2.5 text-slate-700 dark:text-slate-300">{r.customerName}</td>
                      <td className="p-2.5">
                        <div className="space-y-1 max-w-[230px]">
                          {(r.items || []).map((it, idx) => {
                            const bc = erpStore.resolveBarcodeForLineItem(it, r.branchId);
                            return (
                              <div key={idx} className="leading-tight">
                                <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                  {it.nameEn} <span className="font-mono text-rose-600 dark:text-rose-400 ltr-keep">×{it.quantity}</span>
                                </div>
                                {(bc || it.imei1) && (
                                  <div className="flex flex-wrap items-center gap-x-2 text-[10px] font-mono">
                                    {bc && <span className="text-cyan-700 dark:text-cyan-300 ltr-keep">BC: {bc}</span>}
                                    {it.imei1 && <span className="text-amber-700 dark:text-amber-300 ltr-keep">IMEI: {it.imei1}</span>}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </td>
                      <td className="p-2.5 uppercase text-[10px] text-amber-600 dark:text-amber-300 font-semibold whitespace-nowrap">{t(r.condition)}</td>
                      <td className="p-2.5 text-end font-mono text-rose-600 dark:text-rose-400 font-bold ltr-keep whitespace-nowrap">{r.totalRefund.toFixed(2)}</td>
                      <td className="p-2.5 text-end whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            captureSalesReturnPosition(r.id);
                            setPrintModalDoc({ type: 'sales_return', invoice: r });
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 dark:bg-cyan-600 hover:bg-slate-800 dark:hover:bg-cyan-500 text-white font-bold text-[10px]"
                          title={t('Print SALES RETURN')}
                        >
                          <Printer className="w-3 h-3" /> {t('Print')}
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                  {scopedSalesReturns.length === 0 && (
                    <tr><td colSpan={8} className="p-6 text-center text-slate-500">{t('No sales returns recorded yet.')}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleSubmitPurchaseReturn} className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t('Record Purchase Return')}</h3>
            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Scan Barcode / Purchase Bill # + Enter')}</label>
              <div className="relative">
                <Barcode className="w-3.5 h-3.5 text-amber-600 absolute start-2.5 top-2.5" />
                <input
                  type="text"
                  value={purScanInput}
                  onChange={(e) => setPurScanInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && purScanInput.trim()) {
                      e.preventDefault();
                      const q = purScanInput.trim().toLowerCase();
                      const resolved = erpStore.resolveBarcodeScan(purScanInput.trim(), activeBranchId, 'all', { includeZeroStock: true });
                      const hit = scopedPurchases.find((p) =>
                        p.invoiceNumber.toLowerCase() === q ||
                        p.items.some((it) =>
                          (it.barcode || '').toLowerCase() === q ||
                          (it.batchBarcode || '').toLowerCase() === q ||
                          (it.productCode || '').toLowerCase() === q ||
                          (it.imei1 || '').toLowerCase() === q ||
                          (resolved && it.itemId === resolved.product.id)
                        )
                      );
                      if (hit) {
                        setPurInvId(hit.id);
                        setErrorMsg(null);
                        setSuccessMsg(`Matched Purchase ${hit.invoiceNumber} (${hit.partyName}) for "${purScanInput.trim()}".`);
                        setPurScanInput('');
                      } else {
                        setErrorMsg(`No posted purchase bill matched "${purScanInput.trim()}".`);
                      }
                    }
                  }}
                  placeholder={t('Scan product barcode, batch barcode or bill #...')}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-amber-300 dark:border-amber-700 rounded-xl ps-8 pe-3 py-2 text-base md:text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Original Purchase Bill')} *</label>
              <select
                value={purInvId}
                onChange={(e) => setPurInvId(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 text-base md:text-xs text-slate-900 dark:text-white"
              >
                <option value="">-- {t('Select Purchase Invoice')} --</option>
                {scopedPurchases.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.invoiceNumber} — {p.partyName} (QAR {p.totalAmount})
                  </option>
                ))}
              </select>
            </div>
            {selectedPurchase && selectedPurchase.items.length > 0 && (
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 max-h-28 overflow-y-auto">
                <div className="text-[10px] font-bold uppercase text-slate-500">{t('Purchase Items & Batches')}</div>
                {selectedPurchase.items.map((it, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {it.nameEn}{it.color ? ` (${it.color})` : ''}{it.warranty ? ` · ${it.warranty}` : ''}{it.batchNumber ? ` · ${it.batchNumber}` : ''}
                    </span>
                    <span className="font-mono text-amber-700 dark:text-amber-300 shrink-0 ltr-keep">
                      {it.quantity}× {it.unitPrice.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Supplier Return Status')} *</label>
              <select
                value={prStatus}
                onChange={(e) => {
                  const nextStatus = e.target.value as PurchaseReturnStatus;
                  setPrStatus(nextStatus);
                  if (nextStatus !== 'Received' && nextStatus !== 'Defective') {
                    setPrCashReceived('0');
                  }
                }}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 text-base md:text-xs text-slate-900 dark:text-white"
              >
                <option value="Received">{t('Received (Supplier Accepted / Adjust Stock)')}</option>
                <option value="Not Received">{t('Not Received (Stock MUST NOT Increase or Alter)')}</option>
                <option value="Defective">{t('Defective Return')}</option>
                <option value="Pending Supplier Confirmation">{t('Pending Supplier Confirmation')}</option>
              </select>
            </div>
            {prStatus === 'Not Received' && (
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/60 text-amber-800 dark:text-amber-200 text-[11px] flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{t('Protection Active: "Not Received" status will keep physical inventory quantities unchanged.')}</span>
              </div>
            )}
            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Return Amount (QAR)')}</label>
              <input
                type="number"
                dir="ltr"
                value={prAmountOverride}
                onChange={(e) => setPrAmountOverride(e.target.value)}
                placeholder={selectedPurchase ? String(selectedPurchase.totalAmount) : '0.00'}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 text-base md:text-xs text-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Actual Cash Received (QAR)')}</label>
              <input
                type="number"
                min="0"
                step="0.01"
                dir="ltr"
                value={prCashReceived}
                onChange={(e) => setPrCashReceived(e.target.value)}
                disabled={prStatus !== 'Received' && prStatus !== 'Defective'}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 text-base md:text-xs text-slate-900 dark:text-white font-mono disabled:opacity-50"
              />
              <p className="text-[10px] text-slate-500 mt-1">{t('Enter only cash physically received; remaining amount stays as supplier balance adjustment.')}</p>
            </div>
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
              <input type="checkbox" checked={prAdjustSupplier} onChange={(e) => setPrAdjustSupplier(e.target.checked)} className="rounded accent-amber-600" />
              {t('Adjust Supplier Payable Ledger Balance')}
            </label>
            <div>
              <label className="text-slate-600 dark:text-slate-400 block mb-1 font-semibold">{t('Return Reason')} *</label>
              <input
                type="text"
                value={prReason}
                onChange={(e) => setPrReason(e.target.value)}
                placeholder={t('Reason for returning to supplier...')}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 text-base md:text-xs text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={isReadOnly}
              className="w-full py-2.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl font-bold disabled:opacity-50"
            >
              {t('Submit Purchase Return')}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">{t('Purchase Return Register')}</h3>
            <div
              ref={purchaseReturnsScrollRef}
              onScroll={handlePurchaseReturnsScroll}
              onKeyDown={handlePurchaseReturnsKeyDown}
              className="overflow-x-auto"
            >
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 uppercase font-bold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-2.5">{t('Return #')}</th>
                    <th className="p-2.5">{t('Supplier')}</th>
                    <th className="p-2.5">{t('Status')}</th>
                    <th className="p-2.5 text-end">{t('Amount (QAR)')}</th>
                    <th className="p-2.5 text-end">{t('Update / Print')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {scopedPurchaseReturns.map((r) => {
                    const isSelectedRow = selectedPurchaseReturnId === r.id;
                    return (
                    <tr
                      key={r.id}
                      data-erp-row-key={r.id}
                      tabIndex={isSelectedRow ? 0 : -1}
                      onClick={() => capturePurchaseReturnPosition(r.id)}
                      className={`outline-none cursor-pointer ${
                        isSelectedRow
                          ? 'bg-amber-50/90 dark:bg-amber-950/35 ring-1 ring-inset ring-amber-500/50'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="p-2.5 font-mono text-slate-900 dark:text-white font-bold ltr-keep">{r.returnNumber}</td>
                      <td className="p-2.5 text-slate-700 dark:text-slate-300">{r.supplierName}</td>
                      <td className="p-2.5">
                        <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-slate-800 border border-amber-200 dark:border-slate-700 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                          {t(r.status)}
                        </span>
                      </td>
                      <td className="p-2.5 text-end font-mono text-emerald-600 dark:text-emerald-400 font-bold ltr-keep">{r.returnAmount.toFixed(2)}</td>
                      <td className="p-2.5 text-end">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {!isReadOnly && (
                            <select
                              value={r.status}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) =>
                                erpStore.updatePurchaseReturnStatus(r.id, e.target.value as PurchaseReturnStatus, currentUser.name, currentUser.role)
                              }
                              className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded px-2 py-1 text-[10px] text-slate-900 dark:text-white"
                            >
                              <option value="Received">{t('Received')}</option>
                              <option value="Not Received">{t('Not Received')}</option>
                              <option value="Defective">{t('Defective')}</option>
                              <option value="Pending Supplier Confirmation">{t('Pending Confirmation')}</option>
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              capturePurchaseReturnPosition(r.id);
                              setPrintModalDoc({ type: 'purchase_return', invoice: r });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 dark:bg-amber-600 hover:bg-slate-800 dark:hover:bg-amber-500 text-white font-bold text-[10px]"
                            title={t('Print PURCHASE RETURN')}
                          >
                            <Printer className="w-3 h-3" /> {t('Print')}
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                  {scopedPurchaseReturns.length === 0 && (
                    <tr><td colSpan={5} className="p-6 text-center text-slate-500">{t('No purchase returns recorded yet.')}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {printModalDoc && (
        <InvoiceModal
          invoice={printModalDoc.invoice}
          type={printModalDoc.type}
          currentUser={currentUser}
          onClose={() => setPrintModalDoc(null)}
        />
      )}
    </div>
  );
};
