import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  Download,
  Edit3,
  FileText,
  Home,
  Info,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  TrendingUp,
  X,
} from 'lucide-react';
import { EmployeeUser, ShopMoneyAccessRecord } from '../types/erp';
import { erpStore } from '../services/erpStore';
import { isAdminRole } from '../services/security';
import { getQatarTodayYmd } from '../utils/qatarDate';
import { printHtmlInHiddenIframe } from '../utils/directPrint';

interface ShopMoneyAccessViewProps {
  currentUser: EmployeeUser;
  onDirtyChange?: (dirty: boolean) => void;
}

type EntryFormMode = 'VIEW' | 'NEW' | 'EDIT';

const PAGE_SIZE = 8;

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatQar(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDisplayDate(ymd: string): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || '-';
  const [y, m, d] = ymd.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${String(d).padStart(2, '0')} ${months[(m - 1) % 12] || ''} ${y}`;
}

function buildShopMoneyReceiptHtml(record: ShopMoneyAccessRecord, companyName: string, printedBy: string): string {
  const isAdjusted = record.settlementStatus === 'ADJUSTED';
  const statusLabel = isAdjusted
    ? 'ADJUSTED — Goods Received & Purchase Bill Created'
    : 'PENDING — Money Not Yet Adjusted';
  const printedAt = new Date().toLocaleString('en-GB', { hour12: true });

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; max-width: 360px; margin: 0 auto; padding: 14px 12px; border: 1px solid #cbd5e1; border-radius: 8px;">
      <div style="text-align: center; border-bottom: 1.5px dashed #94a3b8; padding-bottom: 10px; margin-bottom: 10px;">
        <div style="font-size: 16px; font-weight: 800; letter-spacing: 0.3px; color: #0f172a;">${escapeHtml(companyName)}</div>
        <div style="font-size: 12px; font-weight: 700; color: #0f766e; margin-top: 2px;">${escapeHtml(record.branchName)}</div>
        <div style="font-size: 13px; font-weight: 800; margin-top: 8px; text-transform: uppercase; letter-spacing: 0.6px; color: #0d9488;">
          Shop Money Access Receipt
        </div>
        <div style="font-size: 10px; color: #475569; margin-top: 2px;">
          Separate Ledger — Not Counted in Sales / Cash Totals
        </div>
      </div>

      <table style="width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 10px;">
        <tr>
          <td style="padding: 4px 0; color: #475569; font-weight: 600;">Invoice Number</td>
          <td style="padding: 4px 0; text-align: right; font-weight: 800; font-family: monospace;">${escapeHtml(record.invoiceNumber)}</td>
        </tr>
        <tr>
          <td style="padding: 4px 0; color: #475569; font-weight: 600;">Date</td>
          <td style="padding: 4px 0; text-align: right; font-weight: 600;">${escapeHtml(formatDisplayDate(record.date))} (${escapeHtml(record.date)})</td>
        </tr>
        <tr>
          <td style="padding: 4px 0; color: #475569; font-weight: 600;">Branch Name</td>
          <td style="padding: 4px 0; text-align: right; font-weight: 600;">${escapeHtml(record.branchName)}</td>
        </tr>
        <tr>
          <td style="padding: 4px 0; color: #475569; font-weight: 600;">Received By</td>
          <td style="padding: 4px 0; text-align: right; font-weight: 700;">${escapeHtml(record.receivedBy)}</td>
        </tr>
        <tr>
          <td style="padding: 4px 0; color: #475569; font-weight: 600;">Entered By</td>
          <td style="padding: 4px 0; text-align: right; font-weight: 600;">${escapeHtml(record.createdBy)}</td>
        </tr>
      </table>

      <div style="background: #f0fdfa; border: 1.5px solid #0d9488; border-radius: 6px; padding: 10px; text-align: center; margin-bottom: 10px;">
        <div style="font-size: 10px; font-weight: 700; text-transform: uppercase; color: #0f766e;">Amount (QAR)</div>
        <div style="font-size: 22px; font-weight: 900; color: #0f172a; margin-top: 2px;">QAR ${escapeHtml(formatQar(record.amount))}</div>
      </div>

      <div style="font-size: 11px; margin-bottom: 10px; padding: 8px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px;">
        <div style="font-weight: 700; color: #334155; margin-bottom: 3px;">Note:</div>
        <div style="color: #0f172a; white-space: pre-wrap; word-break: break-word;">${escapeHtml(record.note || '—')}</div>
      </div>

      <div style="font-size: 11px; padding: 8px; border-radius: 6px; border: 1px solid ${isAdjusted ? '#10b981' : '#f59e0b'}; background: ${isAdjusted ? '#ecfdf5' : '#fffbeb'}; margin-bottom: 12px;">
        <div style="font-weight: 800; color: ${isAdjusted ? '#065f46' : '#92400e'};">${escapeHtml(statusLabel)}</div>
        ${
          isAdjusted
            ? `<div style="margin-top: 4px; color: #065f46;">
                 <div><strong>Purchase / Bill Ref:</strong> ${escapeHtml(record.adjustmentReference)}</div>
                 <div><strong>Adjusted Date:</strong> ${escapeHtml(record.adjustmentDate)} | <strong>By:</strong> ${escapeHtml(record.adjustedBy)}</div>
               </div>`
            : ''
        }
      </div>

      <div style="display: flex; justify-content: space-between; margin-top: 18px; padding-top: 14px; font-size: 10px; color: #475569;">
        <div style="width: 44%; border-top: 1px solid #94a3b8; text-align: center; padding-top: 4px;">Received By Signature</div>
        <div style="width: 44%; border-top: 1px solid #94a3b8; text-align: center; padding-top: 4px;">Authorized Signature</div>
      </div>

      <div style="text-align: center; font-size: 9px; color: #64748b; margin-top: 12px; border-top: 1px dashed #cbd5e1; padding-top: 6px;">
        Printed by ${escapeHtml(printedBy)} on ${escapeHtml(printedAt)}
      </div>
    </div>
  `;
}

export const ShopMoneyAccessView: React.FC<ShopMoneyAccessViewProps> = ({
  currentUser,
  onDirtyChange,
}) => {
  const [, setStoreTick] = useState(0);

  // Subscribe to real-time erpStore updates (including Admin branch switcher changes!)
  useEffect(() => {
    erpStore.ensureModuleCollectionsBound('shop_money_access');
    return erpStore.subscribe(() => setStoreTick((t) => t + 1));
  }, []);

  const isAdmin = isAdminRole(currentUser.role);
  const perms = useMemo(
    () => erpStore.getShopMoneyAccessPermissionsForUser(currentUser),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentUser, erpStore.storeVersion]
  );

  // Resolve the active single concrete branch strictly (never merge all branches)
  const activeBranches = useMemo(
    () => erpStore.branches.filter((b) => !b.isDeleted && b.isActive !== false),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [erpStore.storeVersion]
  );

  const branchResolution = useMemo(() => {
    try {
      const resolved = erpStore.resolveShopMoneyAccessBranch(currentUser);
      return { ok: true as const, ...resolved };
    } catch (err: any) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Unable to determine active branch.',
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, erpStore.activeBranchId, erpStore.openedBranchId, erpStore.storeVersion]);

  const activeBranchId = branchResolution.ok ? branchResolution.branchId : '';
  const activeBranchName = branchResolution.ok ? branchResolution.branchName : '';

  // Strict single-branch records & summary
  const branchRecords = useMemo<ShopMoneyAccessRecord[]>(() => {
    if (!branchResolution.ok || !perms.view) return [];
    try {
      return erpStore.getShopMoneyAccessRecordsForBranch(currentUser, activeBranchId);
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchResolution.ok, perms.view, currentUser, activeBranchId, erpStore.storeVersion]);

  const summary = useMemo(() => {
    if (!branchResolution.ok || !perms.view) return null;
    try {
      return erpStore.getShopMoneyAccessSummaryForBranch(currentUser, activeBranchId);
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchResolution.ok, perms.view, currentUser, activeBranchId, erpStore.storeVersion]);

  // Mode & Entry Form State (DEFAULT: VIEW ONLY — page reload NEVER creates a record)
  const [mode, setMode] = useState<EntryFormMode>('VIEW');
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [lastSavedRecord, setLastSavedRecord] = useState<ShopMoneyAccessRecord | null>(null);

  // Entry Form Fields (exact order: Date, Invoice Number, Branch Name [locked], Amount QAR, Received By, Note)
  const [formDate, setFormDate] = useState<string>(() => getQatarTodayYmd());
  const [formInvoiceNumber, setFormInvoiceNumber] = useState<string>('');
  const [formAmount, setFormAmount] = useState<string>('');
  const [formReceivedBy, setFormReceivedBy] = useState<string>('');
  const [formNote, setFormNote] = useState<string>('');

  const [isSaving, setIsSaving] = useState(false);
  const savingLockRef = useRef(false);

  // Inline feedback banners (no window.alert)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // Filters & Pagination
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'ADJUSTED'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Mark as Adjusted Modal State
  const [adjustTarget, setAdjustTarget] = useState<ShopMoneyAccessRecord | null>(null);
  const [adjustRefInput, setAdjustRefInput] = useState<string>('');
  const [adjustDateInput, setAdjustDateInput] = useState<string>(() => getQatarTodayYmd());
  const [adjustConfirmed, setAdjustConfirmed] = useState<boolean>(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [isAdjusting, setIsAdjusting] = useState<boolean>(false);
  const adjustingLockRef = useRef<boolean>(false);

  // Focus refs
  const amountInputRef = useRef<HTMLInputElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const adjustRefInputRef = useRef<HTMLInputElement | null>(null);

  // Notify parent App about dirty state when in NEW or EDIT mode
  useEffect(() => {
    onDirtyChange?.(mode === 'NEW' || mode === 'EDIT');
    return () => {
      onDirtyChange?.(false);
    };
  }, [mode, onDirtyChange]);

  // Whenever active branch changes (e.g. Admin switches branch in top switcher),
  // immediately reset to View Only & clear previous branch's form/selection/lastSaved!
  const prevBranchRef = useRef<string>(activeBranchId);
  useEffect(() => {
    if (prevBranchRef.current !== activeBranchId) {
      prevBranchRef.current = activeBranchId;
      setMode('VIEW');
      setEditingRecordId(null);
      setSelectedRecordId(null);
      setLastSavedRecord(null);
      setAdjustTarget(null);
      setFormDate(getQatarTodayYmd());
      setFormInvoiceNumber('');
      setFormAmount('');
      setFormReceivedBy('');
      setFormNote('');
      setCurrentPage(1);
      setFeedback(null);
    }
  }, [activeBranchId]);

  // Keep auto-generated invoice number fresh in NEW mode when date or branch records change
  useEffect(() => {
    if (mode === 'NEW' && activeBranchId) {
      const nextInv = erpStore.generateNextShopMoneyAccessInvoiceNumber(activeBranchId, formDate);
      setFormInvoiceNumber(nextInv);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, activeBranchId, formDate, branchRecords.length]);

  const selectedRecord = useMemo(
    () => branchRecords.find((r) => r.id === selectedRecordId) || null,
    [branchRecords, selectedRecordId]
  );

  // Filtered & paginated rows
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return branchRecords.filter((rec) => {
      if (statusFilter !== 'ALL' && rec.settlementStatus !== statusFilter) return false;
      if (dateFrom && rec.date < dateFrom) return false;
      if (dateTo && rec.date > dateTo) return false;
      if (q) {
        const hay = `${rec.invoiceNumber} ${rec.receivedBy} ${rec.note} ${rec.adjustmentReference} ${rec.createdBy}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [branchRecords, statusFilter, dateFrom, dateTo, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRecords = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredRecords.slice(start, start + PAGE_SIZE);
  }, [filteredRecords, safePage]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const resetToViewOnly = useCallback(() => {
    setMode('VIEW');
    setEditingRecordId(null);
    setFormDate(getQatarTodayYmd());
    setFormInvoiceNumber('');
    setFormAmount('');
    setFormReceivedBy('');
    setFormNote('');
  }, []);

  // Activate New Entry Mode (F5 or "+ Add Shop Money Access")
  const enterNewEntryMode = useCallback(() => {
    if (!branchResolution.ok) {
      setFeedback({ type: 'error', message: branchResolution.error });
      return;
    }
    if (!perms.create) {
      setFeedback({
        type: 'error',
        message: 'Access Denied: You do not have permission to create Shop Money Access entries.',
      });
      return;
    }
    const today = getQatarTodayYmd();
    const nextInv = erpStore.generateNextShopMoneyAccessInvoiceNumber(activeBranchId, today);
    setMode('NEW');
    setEditingRecordId(null);
    setLastSavedRecord(null);
    setFormDate(today);
    setFormInvoiceNumber(nextInv);
    setFormAmount('');
    setFormReceivedBy('');
    setFormNote('');
    setFeedback({
      type: 'info',
      message: `New Entry Mode active (F5) for ${activeBranchName}. Fill Amount and Received By, then click Save.`,
    });
    window.setTimeout(() => {
      amountInputRef.current?.focus();
    }, 40);
  }, [branchResolution, perms.create, activeBranchId, activeBranchName]);

  // Activate Edit Mode (F2 or "Edit Selected") — strictly gated by separate Edit permission
  const enterEditMode = useCallback(
    (target?: ShopMoneyAccessRecord | null) => {
      const rec = target || selectedRecord;
      if (!branchResolution.ok) {
        setFeedback({ type: 'error', message: branchResolution.error });
        return;
      }
      if (!perms.edit) {
        setMode('VIEW');
        setEditingRecordId(null);
        setFeedback({
          type: 'error',
          message: 'Permission Required: Separate "Shop Money Access Edit" permission is needed to edit records (F2). Staying in View Only mode.',
        });
        return;
      }
      if (!rec) {
        setFeedback({
          type: 'info',
          message: 'Select a Pending record from the table first, then press F2 to edit.',
        });
        return;
      }
      if (rec.settlementStatus === 'ADJUSTED') {
        setFeedback({
          type: 'error',
          message: `Invoice ${rec.invoiceNumber} is already ADJUSTED (Ref: ${rec.adjustmentReference}) and cannot be edited.`,
        });
        return;
      }
      setSelectedRecordId(rec.id);
      setMode('EDIT');
      setEditingRecordId(rec.id);
      setLastSavedRecord(null);
      setFormDate(rec.date);
      setFormInvoiceNumber(rec.invoiceNumber);
      setFormAmount(String(rec.amount));
      setFormReceivedBy(rec.receivedBy);
      setFormNote(rec.note || '');
      setFeedback({
        type: 'info',
        message: `Edit Mode active (F2) for ${rec.invoiceNumber}. Press Esc or Cancel to return to View Only.`,
      });
      window.setTimeout(() => {
        amountInputRef.current?.focus();
      }, 40);
    },
    [branchResolution, perms.edit, selectedRecord]
  );

  // Keyboard shortcuts: F5 (New Entry), F2 (Edit — permission gated), Escape (cancel modal / exit edit mode)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F5') {
        e.preventDefault();
        e.stopPropagation();
        if (adjustTarget) return;
        enterNewEntryMode();
        return;
      }
      if (e.key === 'F2') {
        e.preventDefault();
        e.stopPropagation();
        if (adjustTarget) return;
        enterEditMode();
        return;
      }
      if (e.key === 'Escape') {
        if (adjustTarget) {
          e.preventDefault();
          e.stopPropagation();
          setAdjustTarget(null);
          setAdjustError(null);
          return;
        }
        if (mode === 'NEW' || mode === 'EDIT') {
          e.preventDefault();
          e.stopPropagation();
          resetToViewOnly();
          setFeedback({ type: 'info', message: 'Returned to View Only mode.' });
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [adjustTarget, enterNewEntryMode, enterEditMode, mode, resetToViewOnly]);

  // Save (Create or Edit)
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingLockRef.current || isSaving) return;
    if (mode === 'VIEW') return;
    if (!branchResolution.ok) {
      setFeedback({ type: 'error', message: branchResolution.error });
      return;
    }

    const parsedAmount = Number(formAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFeedback({ type: 'error', message: 'Please enter a valid Amount (QAR) greater than 0.' });
      amountInputRef.current?.focus();
      return;
    }
    if (!formReceivedBy.trim()) {
      setFeedback({ type: 'error', message: 'Received By is required.' });
      return;
    }

    savingLockRef.current = true;
    setIsSaving(true);
    setFeedback(null);

    try {
      let saved: ShopMoneyAccessRecord;
      if (mode === 'EDIT' && editingRecordId) {
        saved = await erpStore.updateShopMoneyAccessRecord(
          editingRecordId,
          {
            date: formDate,
            amount: parsedAmount,
            receivedBy: formReceivedBy.trim(),
            note: formNote.trim(),
          },
          currentUser
        );
        setFeedback({
          type: 'success',
          message: `Updated ${saved.invoiceNumber} (QAR ${formatQar(saved.amount)}) successfully.`,
        });
      } else {
        saved = await erpStore.createShopMoneyAccessRecord(
          {
            date: formDate,
            invoiceNumber: formInvoiceNumber,
            branchId: activeBranchId,
            amount: parsedAmount,
            receivedBy: formReceivedBy.trim(),
            note: formNote.trim(),
          },
          currentUser
        );
        setFeedback({
          type: 'success',
          message: `Saved ${saved.invoiceNumber} (QAR ${formatQar(saved.amount)}) as PENDING. You can print the receipt now.`,
        });
      }

      setLastSavedRecord(saved);
      setSelectedRecordId(saved.id);
      setMode('VIEW');
      setEditingRecordId(null);
      setFormDate(saved.date);
      setFormInvoiceNumber(saved.invoiceNumber);
      setFormAmount(String(saved.amount));
      setFormReceivedBy(saved.receivedBy);
      setFormNote(saved.note || '');
      setCurrentPage(1);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to save Shop Money Access record.',
      });
    } finally {
      savingLockRef.current = false;
      setIsSaving(false);
    }
  };

  // Print receipt — strictly checks saved record + branch access + Print permission
  const handlePrintRecord = useCallback(
    (recordId: string) => {
      const check = erpStore.canPrintShopMoneyAccessRecord(recordId, currentUser);
      if (!check.allowed || !check.record) {
        setFeedback({
          type: 'error',
          message: check.reason || 'Cannot print this record.',
        });
        return;
      }
      const companyName = erpStore.settings.shopNameEn || 'MY ERP SHOP';
      const html = buildShopMoneyReceiptHtml(
        check.record,
        companyName,
        currentUser.name || currentUser.username || currentUser.id
      );
      printHtmlInHiddenIframe(html, {
        title: `Shop Money Access - ${check.record.invoiceNumber}`,
        pageCss: 'size: auto; margin: 10mm;',
        excludeGlobalStyles: true,
      });
    },
    [currentUser]
  );

  // Open Mark as Adjusted modal
  const openAdjustModal = (rec: ShopMoneyAccessRecord) => {
    if (!perms.adjust) {
      setFeedback({
        type: 'error',
        message: 'Access Denied: Separate "Shop Money Access Adjust" permission is required.',
      });
      return;
    }
    if (rec.settlementStatus === 'ADJUSTED') {
      setFeedback({
        type: 'error',
        message: `${rec.invoiceNumber} is already marked as ADJUSTED and cannot be adjusted again.`,
      });
      return;
    }
    setAdjustTarget(rec);
    setAdjustRefInput('');
    setAdjustDateInput(getQatarTodayYmd());
    setAdjustConfirmed(false);
    setAdjustError(null);
    window.setTimeout(() => {
      adjustRefInputRef.current?.focus();
    }, 50);
  };

  // Execute one-time PENDING -> ADJUSTED transition
  const handleConfirmAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || adjustingLockRef.current || isAdjusting) return;

    if (!adjustConfirmed) {
      setAdjustError('Please confirm that goods have been received and the Purchase Bill has been created.');
      return;
    }
    if (!adjustRefInput.trim()) {
      setAdjustError('Purchase / Product Bill Number is required.');
      adjustRefInputRef.current?.focus();
      return;
    }

    adjustingLockRef.current = true;
    setIsAdjusting(true);
    setAdjustError(null);

    try {
      const updated = await erpStore.adjustShopMoneyAccessRecord(
        adjustTarget.id,
        adjustRefInput.trim(),
        currentUser,
        adjustDateInput
      );
      setAdjustTarget(null);
      setAdjustRefInput('');
      setAdjustConfirmed(false);
      setSelectedRecordId(updated.id);
      if (lastSavedRecord?.id === updated.id) {
        setLastSavedRecord(updated);
      }
      setFeedback({
        type: 'success',
        message: `${updated.invoiceNumber} marked as ADJUSTED (Purchase Bill: ${updated.adjustmentReference}). Pending balance reduced by QAR ${formatQar(updated.amount)}.`,
      });
    } catch (err: any) {
      setAdjustError(err instanceof Error ? err.message : 'Failed to mark record as Adjusted.');
    } finally {
      adjustingLockRef.current = false;
      setIsAdjusting(false);
    }
  };

  // Dedicated branch-isolated CSV export (only active branch filtered records)
  const handleExportCsv = () => {
    if (!branchResolution.ok || filteredRecords.length === 0) {
      setFeedback({ type: 'info', message: 'No records available to export for the active branch.' });
      return;
    }
    const headers = [
      'Date',
      'Branch Name',
      'Invoice Number',
      'Amount (QAR)',
      'Received By',
      'Note',
      'Settlement Status',
      'Adjustment Reference',
      'Adjustment Date',
      'Adjusted By',
      'Created By',
    ];
    const escCsv = (val: string | number) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = filteredRecords.map((r) =>
      [
        r.date,
        r.branchName,
        r.invoiceNumber,
        r.amount.toFixed(2),
        r.receivedBy,
        r.note,
        r.settlementStatus,
        r.adjustmentReference,
        r.adjustmentDate,
        r.adjustedBy,
        r.createdBy,
      ]
        .map(escCsv)
        .join(',')
    );
    const csv = [headers.map(escCsv).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `shop-money-access-${activeBranchId}-${getQatarTodayYmd()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Permission Denied screen
  if (!perms.view) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-white dark:bg-slate-900 p-8 text-center shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto mb-3">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Access Restricted</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            You do not have permission to view Shop Money Access records. Contact your Administrator to enable access.
          </p>
        </div>
      </div>
    );
  }

  // Admin All-Branches Guard: Never merge branches; prompt Admin to pick ONE branch via existing switcher
  if (!branchResolution.ok && isAdmin) {
    return (
      <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-5">
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Home className="w-3.5 h-3.5" />
          <span>Accounts</span>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="font-semibold text-slate-800 dark:text-slate-200">Shop Money Access</span>
        </div>

        <div className="rounded-2xl border border-teal-200 dark:border-teal-800/60 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-teal-50 dark:bg-teal-900/40 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
              <Building2 className="w-6 h-6" />
            </div>
            <div className="flex-1">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Select a Branch to Open Shop Money Access
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Shop Money Access enforces strict single-branch isolation and never merges multiple branches into one register. Choose a branch below or use the top Branch Switcher.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-5">
                {activeBranches.map((br) => (
                  <button
                    key={br.id}
                    type="button"
                    onClick={() => erpStore.openBranchWorkspace(br.id, currentUser.name, currentUser.role)}
                    className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 hover:border-teal-500 hover:bg-teal-50/60 dark:hover:bg-teal-900/30 transition-all text-left group"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {br.shopName || br.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Code: {br.branchCode || br.id}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-teal-600 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!branchResolution.ok) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-white dark:bg-slate-900 p-6 text-center">
          <AlertCircle className="w-8 h-8 text-amber-500 mx-auto mb-2" />
          <div className="font-bold text-slate-900 dark:text-slate-100">Branch Not Configured</div>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{branchResolution.error}</p>
        </div>
      </div>
    );
  }

  const todayFormatted = formatDisplayDate(getQatarTodayYmd());
  const showingFrom = filteredRecords.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const showingTo = Math.min(safePage * PAGE_SIZE, filteredRecords.length);

  return (
    <div className="p-3 sm:p-5 space-y-4 max-w-[1600px] mx-auto">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-1.5">
          <Home className="w-3.5 h-3.5" />
          <span>Accounts</span>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="font-semibold text-slate-800 dark:text-slate-100">Shop Money Access</span>
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium border border-slate-200 dark:border-slate-700">
            <Lock className="w-3 h-3 text-teal-600 dark:text-teal-400" />
            Branch: <strong className="text-slate-900 dark:text-slate-100">{activeBranchName}</strong>
          </span>
          <span className="hidden sm:inline text-slate-400">Shortcuts: F5 New · F2 Edit · Esc Cancel</span>
        </div>
      </div>

      {/* Top Title + Separate Accounting Banner (Matches Reference Design) */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-teal-50 dark:bg-teal-900/40 border border-teal-200/80 dark:border-teal-800 flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
            <Coins className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 leading-tight">
              Shop Money Access
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Separate record for missed billing / unbilled shop money — {activeBranchName}
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200 text-xs sm:text-sm shadow-xs">
          <Info className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          <span className="font-bold">Separate from normal accounts</span>
          <span className="text-emerald-400 dark:text-emerald-700">|</span>
          <span className="text-emerald-800 dark:text-emerald-300">Not counted in sales/cash totals</span>
          <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 hidden sm:block" />
        </div>
      </div>

      {/* 4 Summary KPI Cards (Branch-Isolated — All 6 Tracked Metrics Clearly Visible) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* Card 1: Total Shop Money Access + This Month */}
        <div className="rounded-2xl border border-teal-200/80 dark:border-teal-800/60 bg-gradient-to-br from-teal-50/90 to-emerald-50/50 dark:from-slate-800/95 dark:to-teal-950/40 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-800 dark:text-teal-300">
            <Coins className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span>Total Shop Money Access</span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-sm font-bold text-slate-600 dark:text-slate-400">QAR</span>
            <span className="text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50">
              {formatQar(summary?.totalShopMoneyAccess || 0)}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-teal-700 dark:text-teal-300/90 font-medium">
            <span>This Month: QAR {formatQar(summary?.thisMonthTotal || 0)}</span>
          </div>
        </div>

        {/* Card 2: Pending Amount vs Adjusted Amount */}
        <div className="rounded-2xl border border-amber-200/80 dark:border-amber-800/50 bg-gradient-to-br from-amber-50/80 to-teal-50/30 dark:from-slate-800/95 dark:to-amber-950/30 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-800 dark:text-amber-300">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              Pending Balance
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300">
              Not Adjusted
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-sm font-bold text-slate-600 dark:text-slate-400">QAR</span>
            <span className="text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50">
              {formatQar(summary?.pendingAmount || 0)}
            </span>
          </div>
          <div className="mt-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            Adjusted: QAR {formatQar(summary?.adjustedAmount || 0)}
          </div>
        </div>

        {/* Card 3: Today */}
        <div className="rounded-2xl border border-teal-200/70 dark:border-slate-700 bg-gradient-to-br from-teal-50/70 to-white dark:from-slate-800/95 dark:to-slate-900/90 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-800 dark:text-teal-300">
            <Calendar className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span>Today</span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-sm font-bold text-slate-600 dark:text-slate-400">QAR</span>
            <span className="text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50">
              {formatQar(summary?.todayTotal || 0)}
            </span>
          </div>
          <div className="mt-1.5 text-[11px] font-medium text-teal-700 dark:text-teal-300/90">
            {todayFormatted}
          </div>
        </div>

        {/* Card 4: Records Count */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-gradient-to-br from-slate-50/90 to-teal-50/40 dark:from-slate-800/95 dark:to-slate-900/90 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <FileText className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span>Records Count</span>
          </div>
          <div className="mt-2 text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50">
            {summary?.totalRecords || 0}
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-[11px] font-medium text-slate-600 dark:text-slate-400">
            <span className="text-amber-700 dark:text-amber-400 font-semibold">
              {summary?.pendingCount || 0} Pending
            </span>
            <span>·</span>
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
              {summary?.adjustedCount || 0} Adjusted
            </span>
          </div>
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : feedback.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : feedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <Info className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Grid: Left Table (8 cols) + Right Entry Form & Tracking Card (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT PANEL: Toolbar, Filters, Transaction Table, Pagination */}
        <div className="xl:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
          {/* Toolbar & Filters */}
          <div className="p-3.5 sm:p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {perms.create && (
                <button
                  type="button"
                  onClick={enterNewEntryMode}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-bold shadow-xs transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Shop Money Access (F5)</span>
                </button>
              )}

              {perms.edit && (
                <button
                  type="button"
                  onClick={() => enterEditMode()}
                  disabled={!selectedRecord || selectedRecord.settlementStatus === 'ADJUSTED'}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-teal-300 dark:border-teal-700 bg-teal-50/70 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/50 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold transition-colors"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Selected (F2)</span>
                </button>
              )}

              {/* Locked Active Branch Indicator */}
              <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200">
                <Building2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span className="text-slate-500 dark:text-slate-400">Branch:</span>
                <span className="font-bold">{activeBranchName}</span>
                <Lock className="w-3 h-3 text-slate-400" />
              </div>

              <div className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                <span
                  className={`w-2 h-2 rounded-full ${
                    mode === 'NEW'
                      ? 'bg-teal-500'
                      : mode === 'EDIT'
                      ? 'bg-amber-500'
                      : 'bg-slate-400'
                  }`}
                />
                {mode === 'NEW' ? 'New Entry Mode' : mode === 'EDIT' ? 'Edit Mode' : 'View Only'}
              </div>
            </div>

            {/* Filter Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 items-center">
              <div className="lg:col-span-3 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/70">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">From</span>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setCurrentPage(1);
                  }}
                  aria-label="Filter from date"
                  className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 focus:outline-none"
                />
              </div>

              <div className="lg:col-span-3 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/70">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">To</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    setCurrentPage(1);
                  }}
                  aria-label="Filter to date"
                  className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 focus:outline-none"
                />
              </div>

              <div className="lg:col-span-2">
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as 'ALL' | 'PENDING' | 'ADJUSTED');
                    setCurrentPage(1);
                  }}
                  aria-label="Filter settlement status"
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                >
                  <option value="ALL">All Status</option>
                  <option value="PENDING">Pending Only</option>
                  <option value="ADJUSTED">Adjusted Only</option>
                </select>
              </div>

              <div className="lg:col-span-4 flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Search Invoice No / Received By..."
                    className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                  />
                </div>
                {(dateFrom || dateTo || statusFilter !== 'ALL' || searchQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDateFrom('');
                      setDateTo('');
                      setStatusFilter('ALL');
                      setSearchQuery('');
                      setCurrentPage(1);
                    }}
                    title="Reset filters"
                    className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Transaction Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold">
                  <th className="py-2.5 px-3 whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Branch Name</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Invoice No</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Amount (QAR)</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Received By</th>
                  <th className="py-2.5 px-3">Note / Ref</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 px-4 text-center">
                      <div className="inline-flex flex-col items-center gap-2 text-slate-500 dark:text-slate-400">
                        <Coins className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                        <div className="font-semibold text-sm text-slate-700 dark:text-slate-300">
                          No Shop Money Access records found for {activeBranchName}
                        </div>
                        <p className="text-xs max-w-md">
                          {branchRecords.length === 0
                            ? 'Press F5 or click "+ Add Shop Money Access" to record a real shop money entry for this branch.'
                            : 'No records match your current date, status, or search filters.'}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginatedRecords.map((rec) => {
                    const isSelected = rec.id === selectedRecordId;
                    const isAdjusted = rec.settlementStatus === 'ADJUSTED';
                    return (
                      <tr
                        key={rec.id}
                        onClick={() => setSelectedRecordId(rec.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-teal-50/70 dark:bg-teal-950/40'
                            : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="py-2.5 px-3 whitespace-nowrap font-medium text-slate-700 dark:text-slate-200">
                          {formatDisplayDate(rec.date)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-semibold text-slate-800 dark:text-slate-100">
                          {rec.branchName}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-mono font-bold text-teal-700 dark:text-teal-300">
                          {rec.invoiceNumber}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-right font-extrabold text-slate-900 dark:text-slate-50 tabular-nums">
                          {formatQar(rec.amount)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-800 dark:text-slate-200 font-medium">
                          {rec.receivedBy}
                        </td>
                        <td className="py-2.5 px-3 max-w-[220px]">
                          <div className="text-slate-700 dark:text-slate-300 truncate" title={rec.note || ''}>
                            {rec.note || '—'}
                          </div>
                          {isAdjusted && rec.adjustmentReference && (
                            <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 truncate">
                              Bill Ref: {rec.adjustmentReference} ({rec.adjustmentDate})
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {isAdjusted ? (
                            <span
                              title={`Adjusted on ${rec.adjustmentDate} by ${rec.adjustedBy} — Ref: ${rec.adjustmentReference}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              ADJUSTED
                            </span>
                          ) : (
                            <span
                              title="PENDING — Money Not Yet Adjusted"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                            >
                              <Clock className="w-3 h-3" />
                              PENDING
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-right">
                          <div
                            className="inline-flex items-center gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {perms.print && (
                              <button
                                type="button"
                                onClick={() => handlePrintRecord(rec.id)}
                                title="Print Shop Money Access Receipt"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-teal-500 hover:text-teal-700 dark:hover:text-teal-300 text-[11px] font-semibold transition-colors"
                              >
                                <Printer className="w-3 h-3" />
                                <span>Print</span>
                              </button>
                            )}

                            {!isAdjusted && perms.edit && (
                              <button
                                type="button"
                                onClick={() => enterEditMode(rec)}
                                title="Edit Record (F2)"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-teal-500 hover:text-teal-700 text-[11px] font-semibold transition-colors"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                            )}

                            {!isAdjusted && perms.adjust && (
                              <button
                                type="button"
                                onClick={() => openAdjustModal(rec)}
                                title="Mark as Adjusted (Goods Received & Purchase Bill Created)"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Adjust</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <div>
              Showing <strong className="text-slate-900 dark:text-slate-100">{showingFrom}</strong> –{' '}
              <strong className="text-slate-900 dark:text-slate-100">{showingTo}</strong> of{' '}
              <strong className="text-slate-900 dark:text-slate-100">{filteredRecords.length}</strong> records
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-2.5 py-1 rounded-lg bg-teal-600 text-white font-bold">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                aria-label="Next page"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Entry Form Card + Report & Tracking Info Card */}
        <div className="xl:col-span-4 space-y-4">
          {/* Entry Form Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-teal-50 dark:bg-teal-900/50 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                  {mode === 'EDIT' ? <Edit3 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                </div>
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
                  {mode === 'EDIT'
                    ? 'Edit Shop Money Access'
                    : mode === 'NEW'
                    ? 'Add New Shop Money Access'
                    : 'Shop Money Access Entry'}
                </h2>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                  mode === 'NEW'
                    ? 'bg-teal-100 dark:bg-teal-900/60 text-teal-800 dark:text-teal-200'
                    : mode === 'EDIT'
                    ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {mode === 'NEW' ? 'F5 NEW' : mode === 'EDIT' ? 'F2 EDIT' : 'VIEW ONLY'}
              </span>
            </div>

            {mode === 'VIEW' && (
              <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
                {lastSavedRecord ? (
                  <div className="space-y-1">
                    <div className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Saved: {lastSavedRecord.invoiceNumber}
                    </div>
                    <div>
                      Amount: <strong>QAR {formatQar(lastSavedRecord.amount)}</strong> · Received By:{' '}
                      <strong>{lastSavedRecord.receivedBy}</strong>
                    </div>
                  </div>
                ) : (
                  <div>
                    Page is in <strong>View Only</strong> mode. Press <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 font-mono text-[10px]">F5</kbd> or click <strong>+ Add Shop Money Access</strong> to enter a new record.
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSave} className="mt-4 space-y-3">
              {/* 1. Date */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Date <span className="text-rose-500">*</span>
                </label>
                <input
                  ref={dateInputRef}
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  disabled={mode === 'VIEW' || isSaving}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/60 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </div>

              {/* 2. Invoice Number (Auto-generated, unique per branch) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Invoice Number <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={formInvoiceNumber || (mode === 'VIEW' ? 'Auto-generated on F5' : '')}
                  readOnly
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs sm:text-sm font-mono font-bold text-teal-800 dark:text-teal-300 cursor-not-allowed"
                />
              </div>

              {/* 3. Branch Name (Auto-detected & locked read-only) */}
              <div>
                <label className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  <span>
                    Branch Name <span className="text-rose-500">*</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-teal-700 dark:text-teal-400">
                    <Lock className="w-3 h-3" />
                    Locked
                  </span>
                </label>
                <input
                  type="text"
                  value={activeBranchName}
                  readOnly
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 cursor-not-allowed"
                />
              </div>

              {/* 4. Amount (QAR) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Amount (QAR) <span className="text-rose-500">*</span>
                </label>
                <input
                  ref={amountInputRef}
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value)}
                  disabled={mode === 'VIEW' || isSaving}
                  placeholder="0.00"
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/60 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </div>

              {/* 5. Received By */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Received By <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={formReceivedBy}
                  onChange={(e) => setFormReceivedBy(e.target.value)}
                  disabled={mode === 'VIEW' || isSaving}
                  maxLength={120}
                  placeholder="Person who physically received the money"
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/60 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </div>

              {/* 6. Note (optional) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Note <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <textarea
                  rows={3}
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  disabled={mode === 'VIEW' || isSaving}
                  maxLength={500}
                  placeholder="Reason / note (e.g., missed billing / unbilled shop money)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/60 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/40 resize-none"
                />
              </div>

              {/* Buttons: Save + (Print shown ONLY after successful save) + Clear */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={mode === 'VIEW' || isSaving}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold shadow-xs transition-colors"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSaving ? 'Saving...' : mode === 'EDIT' ? 'Save Changes' : 'Save'}</span>
                </button>

                {/* Print button appears ONLY after a successful save (never for unsaved drafts) */}
                {lastSavedRecord && mode === 'VIEW' && perms.print && (
                  <button
                    type="button"
                    onClick={() => handlePrintRecord(lastSavedRecord.id)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-xs transition-colors"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    resetToViewOnly();
                    setLastSavedRecord(null);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            </form>
          </div>

          {/* Report & Tracking Card (Matches Reference Design) */}
          <div className="rounded-2xl border border-emerald-200/90 dark:border-emerald-800/60 bg-gradient-to-br from-emerald-50/90 to-teal-50/70 dark:from-slate-800/95 dark:to-emerald-950/40 p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                  Report &amp; Tracking
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  This section is tracked separately, similar to recharge records.
                </p>
              </div>
            </div>

            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>Maintained as a separate branch-isolated ledger</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>Not counted in sales, purchase, stock, cash closing, P&amp;L, or any other totals</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>Every entry starts as PENDING until marked ADJUSTED with a Purchase Bill reference</span>
              </li>
            </ul>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredRecords.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900/80 hover:bg-emerald-50 dark:hover:bg-emerald-900/40 disabled:opacity-45 disabled:cursor-not-allowed text-emerald-800 dark:text-emerald-300 text-xs font-bold transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export {activeBranchName} CSV Report</span>
            </button>
          </div>
        </div>
      </div>

      {/* Mark as Adjusted Confirmation Modal (Compact, Centered) */}
      {adjustTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="adjust-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-emerald-50/70 dark:bg-emerald-950/40">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <h3 id="adjust-modal-title" className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                  Mark Shop Money Access as Adjusted
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isAdjusting) {
                    setAdjustTarget(null);
                    setAdjustError(null);
                  }
                }}
                className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-slate-500"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmAdjustment} className="p-5 space-y-3.5">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Invoice Number:</span>
                  <span className="font-mono font-bold text-teal-700 dark:text-teal-300">
                    {adjustTarget.invoiceNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Branch:</span>
                  <span className="font-bold text-slate-900 dark:text-slate-100">{adjustTarget.branchName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Amount (QAR):</span>
                  <span className="font-extrabold text-slate-900 dark:text-slate-100">
                    QAR {formatQar(adjustTarget.amount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Received By:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{adjustTarget.receivedBy}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Purchase / Product Bill Number <span className="text-rose-500">*</span>
                </label>
                <input
                  ref={adjustRefInputRef}
                  type="text"
                  value={adjustRefInput}
                  onChange={(e) => setAdjustRefInput(e.target.value)}
                  maxLength={120}
                  required
                  placeholder="e.g., PUR-2026-0142"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Adjustment Date
                </label>
                <input
                  type="date"
                  value={adjustDateInput}
                  onChange={(e) => setAdjustDateInput(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={adjustConfirmed}
                  onChange={(e) => setAdjustConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400 text-emerald-600 focus:ring-emerald-500"
                />
                <span>
                  I confirm goods have been received and the Purchase Bill is created. This deducts{' '}
                  <strong>QAR {formatQar(adjustTarget.amount)}</strong> from Pending Balance and locks this record permanently as <strong>ADJUSTED</strong>.
                </span>
              </label>

              {adjustError && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{adjustError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={isAdjusting}
                  onClick={() => {
                    setAdjustTarget(null);
                    setAdjustError(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isAdjusting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isAdjusting ? 'Adjusting...' : 'Confirm Adjustment'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
