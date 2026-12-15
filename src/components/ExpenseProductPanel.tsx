import React, { useEffect, useState } from 'react';
import {
  Lock,
  PackageMinus,
  Pencil,
  PlusCircle,
  Printer,
  RotateCcw,
  ShoppingBag,
  X,
} from 'lucide-react';
import { EmployeeUser, ExpenseOutRecord, ExpenseProductStockItem } from '../types/erp';
import { erpStore } from '../services/erpStore';
import { expenseProductAndAtmService } from '../services/expenseProductAndAtmService';
import { useLanguage } from '../i18n/LanguageContext';
import { triggerSavedToast } from '../services/notifySave';
import {
  renderCommonPrintFooterHtml,
  renderCommonPrintHeaderHtml,
  resolveCommonPrintHeaderData,
} from '../utils/commonPrintHeader';
import { printHtmlInHiddenIframe } from '../utils/directPrint';
import { UnifiedPrintFooter, UnifiedPrintHeader } from './UnifiedPrintHeader';

interface ExpenseProductPanelProps {
  currentUser: EmployeeUser;
  branchId: string;
  defaultSupplier?: string;
  defaultInvoiceRef?: string;
}

type PendingEditTarget =
  | { kind: 'product'; item: ExpenseProductStockItem }
  | { kind: 'out'; record: ExpenseOutRecord };

export const ExpenseProductPanel: React.FC<ExpenseProductPanelProps> = ({
  currentUser,
  branchId,
  defaultSupplier = '',
  defaultInvoiceRef = '',
}) => {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [, setTick] = useState(0);
  const [productName, setProductName] = useState('');
  const [purchaseQuantity, setPurchaseQuantity] = useState('1');
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [supplier, setSupplier] = useState(defaultSupplier);
  const [invoiceRef, setInvoiceRef] = useState(defaultInvoiceRef);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Expense Out inline modal state
  const [outTargetId, setOutTargetId] = useState<string | null>(null);
  const [outQty, setOutQty] = useState('1');
  const [outRemarks, setOutRemarks] = useState('');

  // Expense Out Printable Bill Modal
  const [printingOutRecord, setPrintingOutRecord] = useState<ExpenseOutRecord | null>(null);

  // Password-protected "Do you want to edit?" prompt state
  const [passwordPromptTarget, setPasswordPromptTarget] = useState<PendingEditTarget | null>(null);
  const [editPassword, setEditPassword] = useState('');
  const [editPasswordError, setEditPasswordError] = useState<string | null>(null);

  // Unlocked Edit Product form state
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [editProdName, setEditProdName] = useState('');
  const [editProdQty, setEditProdQty] = useState('');
  const [editProdPrice, setEditProdPrice] = useState('');
  const [editProdSupplier, setEditProdSupplier] = useState('');
  const [editProdInvoiceRef, setEditProdInvoiceRef] = useState('');

  // Unlocked Edit Expense Out form state
  const [editingOutId, setEditingOutId] = useState<string | null>(null);
  const [editOutQty, setEditOutQty] = useState('');
  const [editOutRemarks, setEditOutRemarks] = useState('');

  useEffect(() => {
    const unsub = expenseProductAndAtmService.subscribe(() => setTick((v) => v + 1));
    return unsub;
  }, []);

  const effectiveBranchId =
    branchId && branchId !== 'ALL' ? branchId : erpStore.getDefaultBranchId(currentUser.branchId);
  const items = expenseProductAndAtmService.listExpenseProducts(effectiveBranchId);
  const outRecords = expenseProductAndAtmService.listExpenseOutRecords(effectiveBranchId);

  const printExpenseOutVoucher = (rec: ExpenseOutRecord, format: 'thermal76' | 'a4') => {
    const headerData = resolveCommonPrintHeaderData(rec.branchId || effectiveBranchId);
    const linkedProduct = items.find((p) => p.id === rec.expenseProductId);
    const remainingQty = linkedProduct ? linkedProduct.availableQuantity : 0;
    const isThermal = format === 'thermal76';
    const headerHtml = renderCommonPrintHeaderHtml(headerData, {
      layout: isThermal ? 'thermal76' : 'a4',
      documentTitle: 'EXPENSE OUT VOUCHER / إيصال صرف مصروف',
      documentSubtitle: rec.id,
    });
    const footerHtml = renderCommonPrintFooterHtml(headerData, {
      layout: isThermal ? 'thermal76' : 'a4',
      signatures: ['Issued By / الموظف', 'Approved By / المدير'],
      noteText: 'Shop Consumables / Expense Out Receipt',
    });

    const bodyHtml = isThermal
      ? `
        <div class="erp-common-print-thermal print-receipt-76mm" data-erp-print-surface="true" style="width: 72mm; padding: 3mm 2mm;">
          ${headerHtml}
          <div class="erp-common-kv-row"><span>Voucher #:</span><strong>${rec.id}</strong></div>
          <div class="erp-common-kv-row"><span>Date:</span><span>${rec.date}</span></div>
          <div class="erp-common-kv-row"><span>Branch:</span><span>${headerData.branchTitle}</span></div>
          <div class="erp-common-kv-row"><span>Issued By:</span><span>${rec.issuedBy}</span></div>
          <div class="erp-common-divider"></div>
          <div class="erp-common-kv-row"><span>Product:</span><strong>${rec.productName}</strong></div>
          <div class="erp-common-kv-row"><span>Qty Out:</span><strong>${rec.quantityOut}</strong></div>
          <div class="erp-common-kv-row"><span>Unit Cost:</span><span>QAR ${rec.unitCost.toFixed(2)}</span></div>
          <div class="erp-common-total-row"><span>Total Cost:</span><span>QAR ${rec.totalCost.toFixed(2)}</span></div>
          <div class="erp-common-kv-row"><span>Remaining Stock:</span><span>${remainingQty}</span></div>
          ${rec.remarks ? `<div class="erp-common-kv-row"><span>Remarks:</span><span>${rec.remarks}</span></div>` : ''}
          ${footerHtml}
        </div>
      `
      : `
        <div class="erp-common-print-doc" data-erp-print-surface="true" style="padding: 16px;">
          ${headerHtml}
          <div class="erp-common-meta-grid">
            <div><strong>Voucher #:</strong> ${rec.id}</div>
            <div><strong>Date:</strong> ${rec.date}</div>
            <div><strong>Branch:</strong> ${headerData.branchTitle}</div>
            <div><strong>Issued By:</strong> ${rec.issuedBy}</div>
            ${rec.remarks ? `<div style="grid-column: span 2;"><strong>Remarks:</strong> ${rec.remarks}</div>` : ''}
          </div>
          <table class="erp-common-table">
            <thead>
              <tr>
                <th>Product / Consumable</th>
                <th style="text-align:right;">Qty Out</th>
                <th style="text-align:right;">Unit Cost</th>
                <th style="text-align:right;">Total Cost</th>
                <th style="text-align:right;">Remaining Stock</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>${rec.productName}</strong></td>
                <td style="text-align:right;">${rec.quantityOut}</td>
                <td style="text-align:right;">QAR ${rec.unitCost.toFixed(2)}</td>
                <td style="text-align:right;"><strong>QAR ${rec.totalCost.toFixed(2)}</strong></td>
                <td style="text-align:right;">${remainingQty}</td>
              </tr>
            </tbody>
          </table>
          ${footerHtml}
        </div>
      `;

    printHtmlInHiddenIframe(bodyHtml, {
      title: `EXPENSE-OUT-${rec.id}`,
      pageCss: isThermal ? 'size: 76mm auto; margin: 2mm;' : 'size: A4 portrait; margin: 10mm;',
      dir: 'ltr',
    });
  };

  const handleAddExpenseProduct = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      const created = expenseProductAndAtmService.recordExpenseProductPurchase({
        branchId: effectiveBranchId,
        productName,
        purchaseQuantity: Number(purchaseQuantity) || 0,
        purchasePrice: Number(purchasePrice) || 0,
        purchaseDate: new Date().toISOString().slice(0, 10),
        supplier: supplier || defaultSupplier || 'Walk-in Supplier',
        invoiceReference: invoiceRef || defaultInvoiceRef || '',
        createdBy: currentUser.name,
      });
      setProductName('');
      setPurchaseQuantity('1');
      setPurchasePrice('0');
      setSuccess(`${t('Expense Product saved')}: ${created.productName} (Qty ${created.purchaseQuantity})`);
      triggerSavedToast(`Expense Product saved: ${created.productName}`);
    } catch (err: any) {
      setError(err?.message || t('Failed to save Expense Product.'));
    }
  };

  const handleIssueExpenseOut = (e: React.FormEvent) => {
    e.preventDefault();
    if (!outTargetId) return;
    setError(null);
    setSuccess(null);
    try {
      const rec = expenseProductAndAtmService.issueExpenseOut({
        expenseProductId: outTargetId,
        quantityOut: Number(outQty) || 0,
        remarks: outRemarks,
        issuedBy: currentUser.name,
      });
      // Sync with ERP Expenses so reports update automatically
      try {
        (erpStore as any).recordExpense?.(
          {
            branchId: effectiveBranchId,
            category: 'Shop Consumables / Expense Product',
            amount: rec.totalCost,
            description: `EXPENSE OUT: ${rec.productName} x ${rec.quantityOut}${rec.remarks ? ` (${rec.remarks})` : ''}`,
            date: rec.date,
            paymentMethod: 'cash',
          },
          currentUser.name,
          currentUser.role
        );
      } catch {
        // Non-blocking expense ledger sync
      }
      setOutTargetId(null);
      setOutQty('1');
      setOutRemarks('');
      setSuccess(`${t('Expense Out recorded')}: ${rec.productName} (-${rec.quantityOut})`);
      triggerSavedToast(`Expense Out recorded: ${rec.productName}`);
      // Automatically open Expense Out Bill Preview Modal so user can print immediately
      setPrintingOutRecord(rec);
    } catch (err: any) {
      setError(err?.message || t('Failed to issue Expense Out.'));
    }
  };

  const handleCancelOut = (recId: string) => {
    setError(null);
    setSuccess(null);
    try {
      const rec = expenseProductAndAtmService.cancelExpenseOut(recId, currentUser.name);
      setSuccess(`${t('Expense Out cancelled & stock restored')}: ${rec.productName} (+${rec.quantityOut})`);
    } catch (err: any) {
      setError(err?.message || t('Failed to cancel Expense Out.'));
    }
  };

  const requestEditWithPassword = (target: PendingEditTarget) => {
    setPasswordPromptTarget(target);
    setEditPassword('');
    setEditPasswordError(null);
  };

  const handleConfirmEditPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordPromptTarget) return;
    const verified = erpStore.verifyUserOrAdminPassword(editPassword.trim(), currentUser.id);
    if (!verified) {
      setEditPasswordError(t('Invalid password. Please enter your password or Admin password to edit.'));
      return;
    }
    if (passwordPromptTarget.kind === 'product') {
      const it = passwordPromptTarget.item;
      setEditingProductId(it.id);
      setEditProdName(it.productName);
      setEditProdQty(String(it.purchaseQuantity));
      setEditProdPrice(String(it.purchasePrice));
      setEditProdSupplier(it.supplier);
      setEditProdInvoiceRef(it.invoiceReference || '');
      setEditingOutId(null);
    } else {
      const rec = passwordPromptTarget.record;
      setEditingOutId(rec.id);
      setEditOutQty(String(rec.quantityOut));
      setEditOutRemarks(rec.remarks || '');
      setEditingProductId(null);
    }
    setPasswordPromptTarget(null);
    setEditPassword('');
    setEditPasswordError(null);
  };

  const handleSaveEditedProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProductId) return;
    setError(null);
    setSuccess(null);
    try {
      const updated = expenseProductAndAtmService.updateExpenseProduct(editingProductId, {
        productName: editProdName,
        purchaseQuantity: Number(editProdQty),
        purchasePrice: Number(editProdPrice),
        supplier: editProdSupplier,
        invoiceReference: editProdInvoiceRef,
        updatedBy: currentUser.name,
      });
      setEditingProductId(null);
      setSuccess(`${t('Expense Product updated')}: ${updated.productName}`);
      triggerSavedToast(`Expense Product updated: ${updated.productName}`);
    } catch (err: any) {
      setError(err?.message || t('Failed to update Expense Product.'));
    }
  };

  const handleSaveEditedOut = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOutId) return;
    setError(null);
    setSuccess(null);
    try {
      const updated = expenseProductAndAtmService.updateExpenseOut(editingOutId, {
        quantityOut: Number(editOutQty),
        remarks: editOutRemarks,
        updatedBy: currentUser.name,
      });
      setEditingOutId(null);
      setSuccess(`${t('Expense Out updated')}: ${updated.productName} (-${updated.quantityOut})`);
      triggerSavedToast(`Expense Out updated: ${updated.productName}`);
    } catch (err: any) {
      setError(err?.message || t('Failed to update Expense Out.'));
    }
  };

  return (
    <div data-erp-expense-product-section="true" className="my-2">
      <button
        type="button"
        data-erp-expense-product-btn="true"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black shadow-sm transition"
      >
        <ShoppingBag className="w-3.5 h-3.5" />
        <span>{t('EXPENSE PRODUCT STOCK')} ({items.length})</span>
      </button>

      {open && (
        <div className="mt-2 rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-slate-900/95 p-4 space-y-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-amber-200 dark:border-slate-800 pb-2">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                {t('EXPENSE PRODUCT')} — {t('Shop Consumables & Separate Stock')}
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                {t('Plastic Bags, Price Rolls, Packaging Materials — kept strictly separate from normal saleable POS stock.')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          {success && (
            <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {success}
            </div>
          )}

          {/* Add Expense Product Purchase Form */}
          <form onSubmit={handleAddExpenseProduct} className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs">
            <input
              type="text"
              required
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder={t('Product Name (e.g. Plastic Bags)')}
              className="sm:col-span-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white"
            />
            <input
              type="number"
              min="0.01"
              step="any"
              required
              value={purchaseQuantity}
              onChange={(e) => setPurchaseQuantity(e.target.value)}
              placeholder={t('Qty')}
              className="rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white"
            />
            <input
              type="number"
              min="0"
              step="any"
              required
              value={purchasePrice}
              onChange={(e) => setPurchasePrice(e.target.value)}
              placeholder={t('Unit Price (QAR)')}
              className="rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              placeholder={t('Supplier')}
              className="rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black px-3 py-2"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>{t('Add Expense Product')}</span>
            </button>
          </form>

          {/* EXPENSE PRODUCT Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 pr-2">{t('Product Name')}</th>
                  <th className="py-2 pr-2">{t('Purchase Qty')}</th>
                  <th className="py-2 pr-2">{t('Purchase Price')}</th>
                  <th className="py-2 pr-2">{t('Total Cost')}</th>
                  <th className="py-2 pr-2">{t('Available Qty')}</th>
                  <th className="py-2 pr-2">{t('Purchase Date')}</th>
                  <th className="py-2 pr-2">{t('Supplier')}</th>
                  <th className="py-2 pr-2">{t('Invoice Ref')}</th>
                  <th className="py-2 pr-2">{t('Expense Status')}</th>
                  <th className="py-2 text-right">{t('Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-4 text-center text-slate-500 dark:text-slate-400">
                      {t('No Expense Products recorded for this branch yet.')}
                    </td>
                  </tr>
                ) : (
                  items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 pr-2 font-bold text-slate-900 dark:text-white">{item.productName}</td>
                      <td className="py-2 pr-2 font-mono">{item.purchaseQuantity}</td>
                      <td className="py-2 pr-2 font-mono">QAR {item.purchasePrice.toFixed(2)}</td>
                      <td className="py-2 pr-2 font-mono font-bold">QAR {item.totalCost.toFixed(2)}</td>
                      <td className="py-2 pr-2 font-mono font-black text-emerald-700 dark:text-emerald-400">
                        {item.availableQuantity}
                      </td>
                      <td className="py-2 pr-2">{item.purchaseDate}</td>
                      <td className="py-2 pr-2">{item.supplier}</td>
                      <td className="py-2 pr-2 font-mono">{item.invoiceReference || '-'}</td>
                      <td className="py-2 pr-2">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                          {item.expenseStatus}
                        </span>
                      </td>
                      <td className="py-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => requestEditWithPassword({ kind: 'product', item })}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold"
                            title={t('Do you want to edit? (Admin Password Required)')}
                          >
                            <Pencil className="w-3 h-3" />
                            <span>{t('Edit')}</span>
                          </button>
                          <button
                            type="button"
                            disabled={item.availableQuantity <= 0}
                            onClick={() => {
                              setOutTargetId(item.id);
                              setOutQty('1');
                              setOutRemarks('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white text-[11px] font-bold"
                          >
                            <PackageMinus className="w-3 h-3" />
                            <span>{t('EXPENSE OUT')}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Unlocked Edit Expense Product Form */}
          {editingProductId && (
            <form
              onSubmit={handleSaveEditedProduct}
              className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-indigo-300 dark:border-indigo-800 flex flex-wrap items-center gap-2 text-xs"
            >
              <span className="font-black text-indigo-700 dark:text-indigo-300">{t('EDIT EXPENSE PRODUCT')}:</span>
              <input
                type="text"
                required
                value={editProdName}
                onChange={(e) => setEditProdName(e.target.value)}
                placeholder={t('Product Name')}
                className="flex-1 min-w-[140px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
              />
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={editProdQty}
                onChange={(e) => setEditProdQty(e.target.value)}
                placeholder={t('Purchase Qty')}
                className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
              />
              <input
                type="number"
                min="0"
                step="any"
                required
                value={editProdPrice}
                onChange={(e) => setEditProdPrice(e.target.value)}
                placeholder={t('Unit Price')}
                className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={editProdSupplier}
                onChange={(e) => setEditProdSupplier(e.target.value)}
                placeholder={t('Supplier')}
                className="w-32 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={editProdInvoiceRef}
                onChange={(e) => setEditProdInvoiceRef(e.target.value)}
                placeholder={t('Invoice Ref')}
                className="w-32 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold"
              >
                {t('Save Changes')}
              </button>
              <button
                type="button"
                onClick={() => setEditingProductId(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
              >
                {t('Cancel')}
              </button>
            </form>
          )}

          {/* Inline EXPENSE OUT Form */}
          {outTargetId && (
            <form
              onSubmit={handleIssueExpenseOut}
              className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-rose-300 dark:border-rose-800 flex flex-wrap items-center gap-2 text-xs"
            >
              <span className="font-black text-rose-700 dark:text-rose-300">{t('EXPENSE OUT')}:</span>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={outQty}
                onChange={(e) => setOutQty(e.target.value)}
                placeholder={t('Qty Used')}
                className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={outRemarks}
                onChange={(e) => setOutRemarks(e.target.value)}
                placeholder={t('Remarks / Usage note')}
                className="flex-1 min-w-[160px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold"
              >
                {t('Confirm Expense Out')}
              </button>
              <button
                type="button"
                onClick={() => setOutTargetId(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
              >
                {t('Cancel')}
              </button>
            </form>
          )}

          {/* Unlocked Edit Expense Out Form */}
          {editingOutId && (
            <form
              onSubmit={handleSaveEditedOut}
              className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-indigo-300 dark:border-indigo-800 flex flex-wrap items-center gap-2 text-xs"
            >
              <span className="font-black text-indigo-700 dark:text-indigo-300">{t('EDIT EXPENSE OUT')}:</span>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={editOutQty}
                onChange={(e) => setEditOutQty(e.target.value)}
                placeholder={t('Qty Used')}
                className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={editOutRemarks}
                onChange={(e) => setEditOutRemarks(e.target.value)}
                placeholder={t('Remarks')}
                className="flex-1 min-w-[160px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold"
              >
                {t('Save Changes')}
              </button>
              <button
                type="button"
                onClick={() => setEditingOutId(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
              >
                {t('Cancel')}
              </button>
            </form>
          )}

          {/* Recent Expense Out History with Print Bill, Password Edit & Cancel/Restore */}
          {outRecords.length > 0 && (
            <div className="pt-2 border-t border-amber-200 dark:border-slate-800 space-y-1.5">
              <div className="text-[11px] font-black uppercase text-slate-600 dark:text-slate-400">
                {t('Expense Out History')}
              </div>
              <div className="space-y-1">
                {outRecords.slice(0, 12).map((rec) => (
                  <div
                    key={rec.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900 dark:text-white">{rec.productName}</span>
                      <span className="mx-2 font-mono text-rose-600 dark:text-rose-400">-{rec.quantityOut}</span>
                      <span className="text-slate-500 dark:text-slate-400">
                        (QAR {rec.totalCost.toFixed(2)}) · {rec.date} · {rec.issuedBy}
                      </span>
                      {rec.status === 'cancelled' && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-bold">
                          {t('CANCELLED')}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPrintingOutRecord(rec)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-[11px] font-bold text-indigo-700 dark:text-indigo-300"
                      >
                        <Printer className="w-3 h-3" />
                        <span>{t('Print Bill')}</span>
                      </button>
                      {rec.status === 'active' && (
                        <>
                          <button
                            type="button"
                            onClick={() => requestEditWithPassword({ kind: 'out', record: rec })}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 text-[11px] font-bold text-amber-800 dark:text-amber-300"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>{t('Edit')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancelOut(rec.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{t('Cancel & Restore')}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Password-Protected "Do you want to edit?" Modal */}
      {passwordPromptTarget && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <form
            onSubmit={handleConfirmEditPassword}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <div className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                <Lock className="w-4 h-4 text-amber-600" />
                <span>{t('Do you want to edit?')}</span>
              </div>
              <button
                type="button"
                onClick={() => setPasswordPromptTarget(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {t('This record is already saved. Enter your Password / PIN (or Admin Password) to unlock editing:')}
            </p>
            <input
              type="password"
              autoFocus
              required
              value={editPassword}
              onChange={(e) => {
                setEditPassword(e.target.value);
                setEditPasswordError(null);
              }}
              placeholder={t('Enter Password / PIN')}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            {editPasswordError && (
              <div className="text-xs font-bold text-rose-600 dark:text-rose-400">{editPasswordError}</div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPasswordPromptTarget(null)}
                className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                {t('Cancel')}
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-black text-white"
              >
                {t('Verify & Edit')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Expense Out Bill Modal (Unified Print Layout) */}
      {printingOutRecord && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white text-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <span className="text-sm font-black">{t('Expense Out Bill')}</span>
              <button
                type="button"
                onClick={() => setPrintingOutRecord(null)}
                className="text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div data-erp-print-surface="true" className="erp-common-print-doc p-2 border border-slate-200 rounded-xl bg-white">
              <UnifiedPrintHeader
                branchId={printingOutRecord.branchId || effectiveBranchId}
                documentTitle="EXPENSE OUT VOUCHER"
                documentNumber={printingOutRecord.id}
                subtitle={printingOutRecord.date}
              />
              <div className="space-y-1.5 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-600">Product / Consumable:</span>
                  <strong>{printingOutRecord.productName}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Qty Out:</span>
                  <strong>{printingOutRecord.quantityOut}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Unit Cost:</span>
                  <span>QAR {printingOutRecord.unitCost.toFixed(2)}</span>
                </div>
                <div className="erp-common-summary-box flex justify-between font-black text-sm">
                  <span>Total Cost:</span>
                  <span>QAR {printingOutRecord.totalCost.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Issued By:</span>
                  <span>{printingOutRecord.issuedBy}</span>
                </div>
                {printingOutRecord.remarks && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Remarks:</span>
                    <span>{printingOutRecord.remarks}</span>
                  </div>
                )}
              </div>
              <UnifiedPrintFooter
                branchId={printingOutRecord.branchId || effectiveBranchId}
                signatures={['Issued By', 'Approved By']}
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => printExpenseOutVoucher(printingOutRecord, 'thermal76')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t('Print Thermal (76mm)')}</span>
              </button>
              <button
                type="button"
                onClick={() => printExpenseOutVoucher(printingOutRecord, 'a4')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-black"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t('Print A4')}</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintingOutRecord(null)}
                className="px-3 py-1.5 rounded-xl bg-slate-200 text-slate-800 text-xs font-bold"
              >
                {t('Close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
