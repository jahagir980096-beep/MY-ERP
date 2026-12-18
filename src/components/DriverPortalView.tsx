import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Truck,
  LayoutDashboard,
  Building2,
  Globe,
  PlusCircle,
  Clock,
  Wallet,
  HandCoins,
  Send,
  Hourglass,
  CheckCircle2,
  History,
  BarChart3,
  Bell,
  FileSpreadsheet,
  Settings,
  LogOut,
  RefreshCw,
  Printer,
  Menu,
  X,
  Sun,
  Moon,
  ShieldCheck,
  AlertTriangle,
  Calendar,
  ArrowLeft,
  ArrowRight,
  Lock,
  Unlock,
  Package,
  Search,
  Eye,
  FileText,
  Undo2,
} from 'lucide-react';
import type {
  BranchCashCollection,
  DailyCashVoucher,
  DriverCollectionTask,
  EmployeeUser,
  Language,
  ThemeMode,
} from '../types/erp';
import { erpStore } from '../services/erpStore';
import {
  buildFallbackDailyCashRecordFromCollection,
  computeDriverCashMetrics,
  filterRecordsBySelectedBranches,
  getQatarDateTimeParts,
  resolveClosingPaymentBreakdown,
  resolveUserBranchScope,
  roundMoney,
} from '../services/supervisorDriverStoreService';
import { OfficialCashVoucherModal } from './OfficialCashVoucherModal';
import {
  buildCashClosingPayloadFromContext,
  CashClosingPrintModal,
  type CashClosingPrintPayload,
} from './CashClosingPrintModal';
import { normalizeLanguage, useLanguage } from '../i18n/LanguageContext';
import { translatePortal, translatePortalText, type PortalTranslationKey } from '../i18n/portalTranslations';
import { formatNotificationText, formatNotificationTitle } from '../utils/notificationFormatter';
import {
  ERP_BACK_LOCKED_LIGHT_CLASS,
  ERP_ENTRY_LOCK_NOTICE,
  getErpKeyBtnClass,
} from '../utils/erpToolbarTheme';

export interface DriverPortalViewProps {
  currentUser: EmployeeUser;
  inspectedDriver?: EmployeeUser | null;
  onLogout: () => void;
  onReturnToErp?: () => void;
  lang: Language;
  onLangChange: (lang: Language) => void;
  themeMode: ThemeMode;
  onToggleTheme: () => void;
}

type DriverNavModule =
  | 'dashboard'
  | 'assigned_branches'
  | 'all_branches'
  | 'new_collection'
  | 'pending_collection'
  | 'cash_received'
  | 'cash_in_hand'
  | 'handover_to_supervisor'
  | 'pending_confirmation'
  | 'completed_handover'
  | 'daily_history'
  | 'branch_wise'
  | 'notifications'
  | 'reports'
  | 'profile_settings'
  | 'warranty_pickups';

type DashboardTab = 'pending' | 'collected_today' | 'handover_pending' | 'completed';

export const DriverPortalView: React.FC<DriverPortalViewProps> = ({
  currentUser,
  inspectedDriver,
  onLogout,
  onReturnToErp,
  lang,
  onLangChange,
  themeMode,
  onToggleTheme,
}) => {
  const [, setTick] = useState(0);
  const [activeNav, setActiveNavState] = useState<DriverNavModule>('dashboard');
  const [navHistory, setNavHistory] = useState<DriverNavModule[]>(['dashboard']);
  const [navIndex, setNavIndex] = useState(0);
  const { language: ctxLang, setLanguage: ctxSetLanguage } = useLanguage();
  const activeLang = normalizeLanguage(lang || ctxLang);
  const handleSelectLanguage = useCallback(
    (nextLang: Language) => {
      const normalized = normalizeLanguage(nextLang);
      ctxSetLanguage(normalized, currentUser.id);
      onLangChange(normalized);
    },
    [ctxSetLanguage, currentUser.id, onLangChange],
  );
  const pt = useCallback((key: PortalTranslationKey) => translatePortal(activeLang, key), [activeLang]);
  const t = useCallback((text: string) => translatePortalText(activeLang, text), [activeLang]);
  const newEntryModeRef = useRef(false);
  const showFeedbackRef = useRef<(type: 'ok' | 'err', text: string) => void>(() => {});
  const setActiveNav = useCallback(
    (next: DriverNavModule) => {
      if (newEntryModeRef.current && next !== 'new_collection') {
        showFeedbackRef.current('err', ERP_ENTRY_LOCK_NOTICE);
        return;
      }
      setActiveNavState(next);
      setNavHistory((prev) => {
        const sliced = prev.slice(0, navIndex + 1);
        if (sliced[sliced.length - 1] === next) return sliced;
        const updated = [...sliced, next].slice(-30);
        setNavIndex(updated.length - 1);
        return updated;
      });
    },
    [navIndex],
  );
  const canGoBack = navIndex > 0;
  const canGoForward = navIndex < navHistory.length - 1;
  const handleNavBack = useCallback(() => {
    if (newEntryModeRef.current) {
      showFeedbackRef.current('err', ERP_ENTRY_LOCK_NOTICE);
      return;
    }
    if (navIndex <= 0) return;
    const nextIdx = navIndex - 1;
    setNavIndex(nextIdx);
    setActiveNavState(navHistory[nextIdx]);
  }, [navHistory, navIndex]);
  const handleNavForward = useCallback(() => {
    if (newEntryModeRef.current) {
      showFeedbackRef.current('err', ERP_ENTRY_LOCK_NOTICE);
      return;
    }
    if (navIndex >= navHistory.length - 1) return;
    const nextIdx = navIndex + 1;
    setNavIndex(nextIdx);
    setActiveNavState(navHistory[nextIdx]);
  }, [navHistory, navIndex]);
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('pending');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [notifPanelOpen, setNotifPanelOpen] = useState(false);

  // Zero-lag background scroll lock when mobile drawer is open (avoids position:fixed full-DOM reflow on iOS Safari)
  useEffect(() => {
    if (!mobileMenuOpen || typeof document === 'undefined' || typeof window === 'undefined') return;
    if (window.innerWidth >= 1024) return;
    const htmlEl = document.documentElement;
    const bodyEl = document.body;
    const prevHtmlOverflow = htmlEl.style.overflow;
    const prevBodyOverflow = bodyEl.style.overflow;
    const prevBodyOverscroll = bodyEl.style.overscrollBehavior;

    htmlEl.style.overflow = 'hidden';
    bodyEl.style.overflow = 'hidden';
    bodyEl.style.overscrollBehavior = 'none';

    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    const onResize = () => {
      if (window.innerWidth >= 1024) setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onEsc);
      window.removeEventListener('resize', onResize);
      htmlEl.style.overflow = prevHtmlOverflow;
      bodyEl.style.overflow = prevBodyOverflow;
      bodyEl.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, [mobileMenuOpen]);

  // Part 4: Default VIEW ONLY mode; F5 enables New Entry Mode
  const [newEntryMode, setNewEntryMode] = useState(false);
  newEntryModeRef.current = newEntryMode;
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => getQatarDateTimeParts().date);

  // Branch filter state (strictly gated by Admin's 3-mode permission; supports Admin inspecting a specific Driver)
  const scopeUser = inspectedDriver || currentUser;
  const branchScope = useMemo(
    () => resolveUserBranchScope(scopeUser, erpStore.branches),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scopeUser, erpStore.branches.length],
  );
  const [selectedBranchId, setSelectedBranchId] = useState<string>(branchScope.defaultBranchId || 'ALL');

  // Right-hand interactive workflow panel state
  const [activeCollectionId, setActiveCollectionId] = useState<string>('');
  const [receivedInput, setReceivedInput] = useState<string>('');
  const [collectionRemarks, setCollectionRemarks] = useState<string>('Cash received from branch');
  const [selectedSupervisorId, setSelectedSupervisorId] = useState<string>('');
  const [handoverNotes, setHandoverNotes] = useState<string>('');

  // Manual New Cash Collection form (F5)
  const [manualBranchId, setManualBranchId] = useState<string>(branchScope.allowedBranchIds[0] || '');
  const [manualAmount, setManualAmount] = useState<string>('');
  const [manualSalesman, setManualSalesman] = useState<string>('');
  const [manualRemarks, setManualRemarks] = useState<string>('');

  // Feedback & Modals
  const [statusToast, setStatusToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [previewVoucher, setPreviewVoucher] = useState<DailyCashVoucher | null>(null);
  const [closingSlipPayload, setClosingSlipPayload] = useState<CashClosingPrintPayload | null>(null);

  const isRtl = activeLang === 'ar';
  const canCollectCash = currentUser.driverPermissions?.collectCash !== false;
  const canSubmitHandover = currentUser.driverPermissions?.submitHandover !== false;

  const showFeedback = useCallback((type: 'ok' | 'err', text: string) => {
    setStatusToast({ type, text });
    setTimeout(() => setStatusToast(null), 4000);
  }, []);
  showFeedbackRef.current = showFeedback;
  const handleReturnToErpGuarded = useCallback(() => {
    if (newEntryModeRef.current) {
      showFeedback('err', ERP_ENTRY_LOCK_NOTICE);
      return;
    }
    onReturnToErp?.();
  }, [onReturnToErp, showFeedback]);

  useEffect(() => {
    erpStore.ensureModuleCollectionsBound('driver_collection');
    erpStore.ensureModuleCollectionsBound('supervisor_portal');
    const unsub = erpStore.subscribe(() => setTick((v) => v + 1));
    return () => unsub();
  }, []);

  useEffect(() => {
    erpStore.reconcileClosedDailyCashCollections(branchScope.allowedBranchIds, branchScope.mode === 'all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erpStore.dailyCashRecords.length, branchScope.mode, branchScope.allowedBranchIds.join(',')]);

  useEffect(() => {
    if (!branchScope.canSelectAll && selectedBranchId === 'ALL') {
      setSelectedBranchId(branchScope.allowedBranchIds[0] || '');
    }
    if (!manualBranchId && branchScope.allowedBranchIds[0]) {
      setManualBranchId(branchScope.allowedBranchIds[0]);
    }
  }, [branchScope, selectedBranchId, manualBranchId]);

  const authorizedBranches = useMemo(() => {
    const driverAuthorized = inspectedDriver
      ? erpStore.getAuthorizedBranchesForDriver(inspectedDriver)
      : erpStore.getAuthorizedBranchesForDriver(currentUser);
    if (branchScope.mode === 'all') return driverAuthorized;
    const set = new Set(branchScope.allowedBranchIds);
    return driverAuthorized.filter((b) => set.has(b.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchScope, inspectedDriver, currentUser, erpStore.branches, erpStore.storeVersion]);

  const supervisors = useMemo(
    () =>
      erpStore.employees.filter(
        (e) => !e.isDeleted && e.status === 'active' && (e.role === 'supervisor' || e.role === 'super_admin' || e.role === 'owner'),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [erpStore.employees, erpStore.storeVersion],
  );

  useEffect(() => {
    if (!selectedSupervisorId && supervisors.length > 0) {
      const firstSup = supervisors.find((s) => s.role === 'supervisor') || supervisors[0];
      setSelectedSupervisorId(firstSup.id);
    }
  }, [supervisors, selectedSupervisorId]);

  // Scoped Branch Cash Collections (strictly enforcing Admin's single / multiple / all permission)
  const scopedCollections = useMemo(() => {
    const filterVal = selectedBranchId === 'ALL' && branchScope.canSelectAll ? 'ALL' : selectedBranchId || branchScope.defaultBranchId;
    const branchFiltered = filterRecordsBySelectedBranches(
      erpStore.branchCashCollections,
      filterVal,
      branchScope.allowedBranchIds,
      branchScope.mode === 'all',
    );
    const driverFiltered = inspectedDriver
      ? branchFiltered.filter(
          (c) =>
            !c.driverId ||
            c.driverId === inspectedDriver.id ||
            (c.partialCollections || []).some((p) => p.driverId === inspectedDriver.id) ||
            (c.supervisorReceipts || []).some((r) => r.driverId === inspectedDriver.id),
        )
      : branchFiltered;
    return driverFiltered.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erpStore.branchCashCollections, erpStore.storeVersion, selectedBranchId, branchScope, inspectedDriver]);

  // Scoped COD invoice tasks (preserved legacy workflow)
  const scopedCodTasks = useMemo(() => {
    const filterVal = selectedBranchId === 'ALL' && branchScope.canSelectAll ? 'ALL' : selectedBranchId || branchScope.defaultBranchId;
    const base = erpStore.driverCollectionTasks.filter(
      (t) => t.driverId === scopeUser.id || branchScope.mode === 'all' || branchScope.allowedBranchIds.includes(t.branchId),
    );
    return filterRecordsBySelectedBranches(base, filterVal, branchScope.allowedBranchIds, branchScope.mode === 'all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erpStore.driverCollectionTasks, erpStore.storeVersion, selectedBranchId, branchScope, scopeUser.id]);

  // Scoped Daily Cash Vouchers (for completed handover voucher print)
  const scopedVouchers = useMemo(() => {
    const filterVal = selectedBranchId === 'ALL' && branchScope.canSelectAll ? 'ALL' : selectedBranchId || branchScope.defaultBranchId;
    return filterRecordsBySelectedBranches(
      erpStore.dailyCashVouchers,
      filterVal,
      branchScope.allowedBranchIds,
      branchScope.mode === 'all',
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erpStore.dailyCashVouchers, erpStore.storeVersion, selectedBranchId, branchScope]);

  // Scoped Notifications (strictly filtered by active driver scope & selected branch)
  const myNotifications = useMemo(() => {
    const filterVal =
      selectedBranchId === 'ALL' && branchScope.canSelectAll
        ? 'ALL'
        : selectedBranchId || branchScope.defaultBranchId;
    const rawBase = erpStore.getNotificationsForUser(scopeUser);
    const base =
      scopeUser.role === 'driver'
        ? rawBase
        : rawBase.filter((n) => Boolean(n.targetRoles?.includes('driver')));
    const allowedSet = new Set(branchScope.allowedBranchIds.map((b) => erpStore.resolveCanonicalBranchId(b)));
    return base.filter((n) => {
      if (filterVal === 'ALL') {
        if (branchScope.mode === 'all') return true;
        if (!n.branchId || n.branchId === 'ALL') {
          return (
            !n.targetBranchIds?.length ||
            n.targetBranchIds.some((b) => b !== 'ALL' && allowedSet.has(erpStore.resolveCanonicalBranchId(b)))
          );
        }
        return allowedSet.has(erpStore.resolveCanonicalBranchId(n.branchId));
      }
      return erpStore.notificationMatchesBranch(n, filterVal);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeUser, selectedBranchId, branchScope, erpStore.staffNotifications, erpStore.storeVersion]);
  const isNotifRead = useCallback(
    (n: { read: boolean; readByUserIds?: string[] }) =>
      erpStore.isNotificationReadByUser(n as any, currentUser),
    [currentUser],
  );
  const unreadNotifCount = myNotifications.filter((n) => !isNotifRead(n)).length;

  // Scoped Warranty Pickup Tasks (preserved)
  const myWarrantyTasks = useMemo(
    () =>
      erpStore.warrantyCollectionTasks.filter(
        (w) =>
          w.assignedDriverId === scopeUser.id ||
          (branchScope.mode === 'all' || branchScope.allowedBranchIds.includes(w.branchId)),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [erpStore.warrantyCollectionTasks, erpStore.storeVersion, scopeUser.id, branchScope],
  );

  // Metrics
  const metrics = useMemo(
    () => computeDriverCashMetrics(scopedCollections, scopedCodTasks, selectedDate),
    [scopedCollections, scopedCodTasks, selectedDate],
  );

  const pendingCollections = useMemo(
    () => scopedCollections.filter((c) => c.status === 'pending_collection' || c.status === 'partial_collected'),
    [scopedCollections],
  );
  const collectedTodayList = useMemo(
    () =>
      scopedCollections.filter(
        (c) =>
          c.status !== 'cancelled' &&
          c.driverReceivedAmount > 0 &&
          (c.closingDate === selectedDate ||
            (c.partialCollections || []).some((p) => getQatarDateTimeParts(p.collectedAt).date === selectedDate)),
      ),
    [scopedCollections, selectedDate],
  );
  const cashInHandList = useMemo(
    () =>
      scopedCollections.filter(
        (c) =>
          (c.status === 'partial_collected' || c.status === 'driver_received') &&
          c.driverReceivedAmount > c.supervisorReceivedAmount,
      ),
    [scopedCollections],
  );
  const handoverPendingList = useMemo(
    () => scopedCollections.filter((c) => c.status === 'handover_pending'),
    [scopedCollections],
  );
  const completedList = useMemo(
    () => scopedCollections.filter((c) => c.status === 'completed' || c.status === 'supervisor_received' || c.status === 'disputed'),
    [scopedCollections],
  );

  const activeCollection: BranchCashCollection | undefined = useMemo(() => {
    if (activeCollectionId) {
      const found = scopedCollections.find((c) => c.id === activeCollectionId);
      if (found) return found;
    }
    return pendingCollections[0] || cashInHandList[0] || handoverPendingList[0] || completedList[0];
  }, [activeCollectionId, scopedCollections, pendingCollections, cashInHandList, handoverPendingList, completedList]);

  useEffect(() => {
    if (activeCollection) {
      setReceivedInput(
        activeCollection.remainingPendingAmount > 0
          ? String(activeCollection.remainingPendingAmount)
          : String(activeCollection.driverReceivedAmount || activeCollection.closingAmount),
      );
    }
  }, [activeCollection?.id, activeCollection?.remainingPendingAmount]);

  // Keyboard shortcuts (Part 4: Preserve F2, F3, F5, F7, F8, F9, F10, F11, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F5') {
        e.preventDefault();
        if (newEntryMode) return;
        if (!canCollectCash) {
          showFeedback('err', 'New Cash Collection permission not enabled.');
          return;
        }
        setActiveNav('new_collection');
        setNewEntryMode(true);
        showFeedback('ok', 'New Entry Mode Unlocked (F5)');
      } else if (e.key === 'Escape' || e.key === 'F3') {
        if (document.querySelector('[data-erp-cancel-confirm-dialog="true"]')) {
          return;
        }
        if (notifPanelOpen) {
          e.preventDefault();
          setNotifPanelOpen(false);
        } else if (previewVoucher) {
          e.preventDefault();
          setPreviewVoucher(null);
        } else if (newEntryMode) {
          e.preventDefault();
          setNewEntryMode(false);
          showFeedback('ok', 'Returned to VIEW ONLY Mode');
        } else if (e.key === 'Escape') {
          const activeEl = document.activeElement as HTMLElement | null;
          const tag = activeEl?.tagName?.toLowerCase();
          const isEditingField =
            tag === 'input' ||
            tag === 'textarea' ||
            tag === 'select' ||
            Boolean(activeEl?.isContentEditable);
          if (isEditingField) return;
          if (activeNav !== 'dashboard') {
            e.preventDefault();
            if (canGoBack) handleNavBack();
            else setActiveNav('dashboard');
          } else if (onReturnToErp) {
            e.preventDefault();
            onReturnToErp();
          }
        }
      } else if (e.key === 'F8') {
        e.preventDefault();
        const latestVoucher = scopedVouchers[0];
        if (latestVoucher) {
          setPreviewVoucher(latestVoucher);
        } else {
          showFeedback('err', t('No Cash Voucher available for printing.'));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    notifPanelOpen,
    canCollectCash,
    newEntryMode,
    previewVoucher,
    scopedVouchers,
    showFeedback,
    activeNav,
    canGoBack,
    handleNavBack,
    onReturnToErp,
  ]);

  const handleConfirmCollection = (col: BranchCashCollection) => {
    if (!canCollectCash) {
      showFeedback('err', t('You do not have permission to collect cash.'));
      return;
    }
    const amt = roundMoney(parseFloat(receivedInput));
    if (!Number.isFinite(amt) || amt <= 0) {
      showFeedback('err', t('Please enter a valid cash amount.'));
      return;
    }
    try {
      const updated = erpStore.driverRecordBranchCashCollection({
        collectionId: col.id,
        receivedAmount: amt,
        remarks: collectionRemarks,
        driverUser: currentUser,
      });
      showFeedback(
        'ok',
        updated.remainingPendingAmount > 0
          ? `Partial Collection QAR ${amt.toFixed(2)} saved! Remaining Pending: QAR ${updated.remainingPendingAmount.toFixed(2)}`
          : `Full Collection QAR ${amt.toFixed(2)} confirmed (${updated.collectionRefNumber})!`,
      );
      setActiveCollectionId(updated.id);
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'Collection failed');
    }
  };

  const handleSubmitHandover = (col: BranchCashCollection) => {
    if (!canSubmitHandover) {
      showFeedback('err', t('You do not have permission to submit handover.'));
      return;
    }
    try {
      const sup = supervisors.find((s) => s.id === selectedSupervisorId);
      const updated = erpStore.driverSubmitBranchCashHandover({
        collectionId: col.id,
        supervisorId: sup?.id,
        supervisorName: sup?.name,
        notes: handoverNotes || `Handover by ${currentUser.name}`,
        driverUser: currentUser,
      });
      showFeedback('ok', `Handover QAR ${updated.driverReceivedAmount.toFixed(2)} sent to ${updated.handoverTargetSupervisorName}!`);
      setHandoverNotes('');
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'Handover failed');
    }
  };

  const handleManualNewCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEntryMode) {
      showFeedback('err', 'VIEW ONLY Mode active — Press F5 to enable New Entry Mode.');
      return;
    }
    const amt = roundMoney(parseFloat(manualAmount));
    if (!manualBranchId || !Number.isFinite(amt) || amt <= 0) {
      showFeedback('err', t('Please select a branch and enter a valid amount.'));
      return;
    }
    try {
      const created = erpStore.createManualBranchCashCollection({
        branchId: manualBranchId,
        closingDate: selectedDate,
        closingAmount: amt,
        salesmanName: manualSalesman || currentUser.name,
        remarks: manualRemarks,
        actorUser: currentUser,
      });
      setManualAmount('');
      setManualSalesman('');
      setManualRemarks('');
      setNewEntryMode(false);
      setActiveCollectionId(created.id);
      setActiveNav('dashboard');
      showFeedback('ok', `Cash Entry ${created.closingRefNumber} created! Ready for collection.`);
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'Entry creation failed');
    }
  };

  const handleCodCollect = async (task: DriverCollectionTask) => {
    try {
      await erpStore.driverCollectAndSubmitTask(
        task.id,
        'collect',
        { collectedCash: task.collectionAmount, driverNotes: 'Collected via Driver Portal' },
        currentUser
      );
      showFeedback('ok', `COD Task ${task.taskNumber} collected (QAR ${task.collectionAmount.toFixed(2)})`);
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'COD collect error');
    }
  };

  const handleCodSubmit = async (task: DriverCollectionTask) => {
    try {
      await erpStore.driverCollectAndSubmitTask(
        task.id,
        'submit',
        { driverNotes: 'Submitted to Supervisor via Driver Portal' },
        currentUser
      );
      showFeedback('ok', `COD Task ${task.taskNumber} submitted to Supervisor`);
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'COD submit error');
    }
  };

  const handleExportReportExcel = () => {
    const rows = scopedCollections.map((c) => ({
      'Closing Ref': c.closingRefNumber,
      'Collection Ref': c.collectionRefNumber || '—',
      Date: c.closingDate,
      Time: c.closingTime,
      Branch: c.branchName,
      Salesman: c.salesmanName,
      'Closing Amount (QAR)': c.closingAmount,
      'Driver Received (QAR)': c.driverReceivedAmount,
      'Remaining Pending (QAR)': c.remainingPendingAmount,
      'Supervisor Received (QAR)': c.supervisorReceivedAmount,
      'Voucher No': c.voucherNumber || '—',
      Status: c.status.toUpperCase(),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Driver Collections');
    XLSX.writeFile(wb, `Driver_Cash_Report_${selectedDate}.xlsx`);
  };

  const branchSummaryRows = useMemo(() => {
    return authorizedBranches.map((br) => {
      const list = scopedCollections.filter((c) => c.branchId === br.id && c.status !== 'cancelled');
      const totalClosing = roundMoney(list.reduce((s, c) => s + c.closingAmount, 0));
      const totalCollected = roundMoney(list.reduce((s, c) => s + c.driverReceivedAmount, 0));
      const totalPending = roundMoney(list.reduce((s, c) => s + c.remainingPendingAmount, 0));
      const totalHandedOver = roundMoney(list.reduce((s, c) => s + c.supervisorReceivedAmount, 0));
      return { branch: br, count: list.length, totalClosing, totalCollected, totalPending, totalHandedOver };
    });
  }, [authorizedBranches, scopedCollections]);

  const statusBadge = (status: BranchCashCollection['status']) => {
    const styles: Record<string, string> = {
      pending_collection: 'bg-amber-100 text-amber-800 border-amber-300',
      partial_collected: 'bg-orange-100 text-orange-800 border-orange-300',
      driver_received: 'bg-sky-100 text-sky-800 border-sky-300',
      handover_pending: 'bg-indigo-100 text-indigo-800 border-indigo-300',
      supervisor_received: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      completed: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      disputed: 'bg-rose-100 text-rose-800 border-rose-300',
      cancelled: 'bg-slate-200 text-slate-600 border-slate-300',
    };
    const labels: Record<string, string> = {
      pending_collection: 'Waiting for Collection',
      partial_collected: 'Partial Collected',
      driver_received: 'Cash in Hand',
      handover_pending: 'Handover Pending',
      supervisor_received: 'Supervisor Received',
      completed: 'Completed',
      disputed: 'Disputed / Diff',
      cancelled: 'Cancelled',
    };
    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold ${styles[status] || ''}`}>
        {t(status) !== status ? t(status) : t(labels[status] || status)}
      </span>
    );
  };

  // Sidebar items covering all 15 Driver Cash Collection Portal modules (+ Warranty Pickups, 4-language translated)
  const navItems: Array<{ id: DriverNavModule; label: string; icon: React.ReactNode; badge?: number; hidden?: boolean }> = [
    { id: 'dashboard', label: pt('drv_mod_dashboard'), icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'assigned_branches', label: pt('drv_mod_assigned_branches'), icon: <Building2 className="w-4 h-4" />, badge: authorizedBranches.length },
    { id: 'all_branches', label: pt('drv_mod_all_branches'), icon: <Globe className="w-4 h-4" />, hidden: !branchScope.canSelectAll },
    { id: 'new_collection', label: pt('drv_mod_new_collection'), icon: <PlusCircle className="w-4 h-4" /> },
    { id: 'pending_collection', label: pt('drv_mod_pending_collection'), icon: <Clock className="w-4 h-4" />, badge: pendingCollections.length },
    { id: 'cash_received', label: pt('drv_mod_cash_received'), icon: <HandCoins className="w-4 h-4" /> },
    { id: 'cash_in_hand', label: pt('drv_mod_cash_in_hand'), icon: <Wallet className="w-4 h-4" />, badge: cashInHandList.length },
    { id: 'handover_to_supervisor', label: pt('drv_mod_handover_to_supervisor'), icon: <Send className="w-4 h-4" /> },
    { id: 'pending_confirmation', label: pt('drv_mod_pending_confirmation'), icon: <Hourglass className="w-4 h-4" />, badge: handoverPendingList.length },
    { id: 'completed_handover', label: pt('drv_mod_completed_handover'), icon: <CheckCircle2 className="w-4 h-4" /> },
    { id: 'daily_history', label: pt('drv_mod_daily_history'), icon: <History className="w-4 h-4" /> },
    { id: 'branch_wise', label: pt('drv_mod_branch_wise'), icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'warranty_pickups', label: pt('drv_mod_warranty_pickups'), icon: <Package className="w-4 h-4" />, badge: myWarrantyTasks.filter((w) => w.status === 'assigned_to_driver').length },
    { id: 'notifications', label: pt('drv_mod_notifications'), icon: <Bell className="w-4 h-4" />, badge: unreadNotifCount },
    { id: 'reports', label: pt('drv_mod_reports'), icon: <FileSpreadsheet className="w-4 h-4" /> },
    { id: 'profile_settings', label: pt('drv_mod_profile_settings'), icon: <Settings className="w-4 h-4" /> },
  ];

  const activeDashboardRows = useMemo(() => {
    const list =
      dashboardTab === 'pending'
        ? pendingCollections
        : dashboardTab === 'collected_today'
        ? collectedTodayList
        : dashboardTab === 'handover_pending'
        ? handoverPendingList
        : completedList;
    if (!searchTerm.trim()) return list;
    const q = searchTerm.toLowerCase();
    return list.filter(
      (c) =>
        c.branchName.toLowerCase().includes(q) ||
        c.closingRefNumber.toLowerCase().includes(q) ||
        (c.collectionRefNumber || '').toLowerCase().includes(q) ||
        c.salesmanName.toLowerCase().includes(q),
    );
  }, [dashboardTab, pendingCollections, collectedTodayList, handoverPendingList, completedList, searchTerm]);

  const flowMax = Math.max(
    1,
    metrics.pendingCollectionAmount + metrics.collectedTodayAmount,
    metrics.collectedTodayAmount,
    metrics.handoverCompletedAmount,
    metrics.cashInHandAmount,
  );

  const workflowStepIndex = !activeCollection
    ? 1
    : activeCollection.status === 'completed' || activeCollection.status === 'supervisor_received'
    ? 3
    : activeCollection.status === 'driver_received' || activeCollection.status === 'handover_pending'
    ? 2
    : 1;

  const openVoucherById = (voucherId?: string) => {
    if (!voucherId) return;
    const found = erpStore.dailyCashVouchers.find((v) => v.id === voucherId);
    if (found) setPreviewVoucher(found);
  };

  const openClosingSlipForCollection = useCallback((col: BranchCashCollection) => {
    const breakdown = resolveClosingPaymentBreakdown(col, erpStore.dailyCashRecords);
    const record = breakdown.record || buildFallbackDailyCashRecordFromCollection(col, breakdown);
    const payload = buildCashClosingPayloadFromContext({ record });
    setClosingSlipPayload(payload);
  }, []);

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="h-full flex flex-col overflow-hidden bg-gradient-to-br from-[#FFFBFD] via-[#FDF5F8] to-[#F8EEF3] dark:bg-none dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Pink-White Header Bar — cleanly aligned single-row on both mobile and desktop */}
      <header className="shrink-0 z-40 h-14 bg-gradient-to-r from-white via-[#FFF7FA] to-[#FDF0F5] dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 text-slate-900 dark:text-slate-100 border-b border-[#E9B7C8]/80 dark:border-slate-800 shadow-2xs flex items-center justify-between gap-1.5 sm:gap-3 px-2.5 sm:px-4">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden w-8 h-8 shrink-0 rounded-lg bg-white/90 hover:bg-[#FDF0F5] active:scale-95 text-[#5E1D3C] border border-[#E6B8C8]/90 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700 flex items-center justify-center touch-manipulation transition-transform"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-xl bg-[#FCE7EF] dark:bg-rose-950/60 text-[#7D1747] dark:text-rose-200 border border-[#E2AFC3] dark:border-rose-800/70 flex items-center justify-center shadow-2xs">
              <Truck className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="leading-tight min-w-0">
              <div className="text-xs sm:text-sm font-black tracking-wide text-slate-900 dark:text-white truncate">
                <span className="sm:hidden">{t('DRIVER PORTAL')}</span>
                <span className="hidden sm:inline">MY ERP SHOP</span>
              </div>
              <div className="text-[9.5px] sm:text-[10px] font-semibold text-[#7D1747] dark:text-rose-300 truncate">
                <span className="sm:hidden">MY ERP SHOP</span>
                <span className="hidden sm:inline">{pt('erp_management_system')}</span>
              </div>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-1 ml-1 shrink-0">
            <button
              type="button"
              onClick={handleNavBack}
              disabled={!canGoBack || newEntryMode}
              className={
                newEntryMode
                  ? `p-1.5 rounded-lg border ${ERP_BACK_LOCKED_LIGHT_CLASS}`
                  : 'p-1.5 rounded-lg bg-white/90 hover:bg-[#FDF0F5] text-[#5E1D3C] border border-[#E6B8C8]/90 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700 disabled:opacity-35 disabled:pointer-events-none'
              }
              title={newEntryMode ? ERP_ENTRY_LOCK_NOTICE : pt('back')}
              aria-label={pt('back')}
            >
              {newEntryMode ? <Lock className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={handleNavForward}
              disabled={!canGoForward || newEntryMode}
              className={
                newEntryMode
                  ? `p-1.5 rounded-lg border ${ERP_BACK_LOCKED_LIGHT_CLASS}`
                  : 'p-1.5 rounded-lg bg-white/90 hover:bg-[#FDF0F5] text-[#5E1D3C] border border-[#E6B8C8]/90 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700 disabled:opacity-35 disabled:pointer-events-none'
              }
              title={newEntryMode ? ERP_ENTRY_LOCK_NOTICE : pt('forward')}
              aria-label={pt('forward')}
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {onReturnToErp && (
            <button
              type="button"
              disabled={newEntryMode}
              onClick={handleReturnToErpGuarded}
              title={newEntryMode ? ERP_ENTRY_LOCK_NOTICE : pt('main_erp')}
              className={`inline-flex shrink-0 ml-1 items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                newEntryMode
                  ? ERP_BACK_LOCKED_LIGHT_CLASS
                  : 'bg-[#FCE7EF] hover:bg-[#F9D8E5] text-[#7D1747] border-[#E2AFC3] dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-rose-200 dark:border-slate-700'
              }`}
            >
              {newEntryMode ? <Lock className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />} {pt('main_erp')}
            </button>
          )}
        </div>

        {/* Center Portal Banner — soft Pink-White pill */}
        <div className="hidden lg:flex px-4 py-1.5 rounded-xl bg-[#FDF2F6] dark:bg-slate-800/90 text-[#7D1747] dark:text-rose-200 border border-[#E6B8C8] dark:border-rose-800/60 shadow-2xs items-center gap-2 shrink-0">
          <Truck className="w-4 h-4 text-[#8E335C] dark:text-rose-300" />
          <h1 className="text-xs xl:text-sm font-extrabold tracking-wide uppercase whitespace-nowrap">
            {pt('drv_portal_title')}
          </h1>
          {inspectedDriver && (
            <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-700 text-[#6B1D42] dark:text-rose-100 border border-[#E2AFC3] dark:border-slate-600 text-[10.5px] font-black tracking-normal normal-case">
              {inspectedDriver.name}
            </span>
          )}
        </div>

        {/* Right Controls — strictly single-row, zero overlap */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            disabled={newEntryMode}
            onClick={() => setActiveNav('dashboard')}
            className={`inline-flex items-center justify-center gap-1.5 h-8 px-2 sm:px-2.5 rounded-lg border text-xs font-bold touch-manipulation transition-colors ${
              newEntryMode
                ? ERP_BACK_LOCKED_LIGHT_CLASS
                : activeNav === 'dashboard'
                ? 'bg-[#FCE7EF] text-[#7D1747] border-[#DFACC0] shadow-2xs dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-700'
                : 'bg-white/90 text-[#5E1D3C] border-[#E6B8C8] hover:bg-[#FDF0F5] dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-700'
            }`}
            title={newEntryMode ? ERP_ENTRY_LOCK_NOTICE : pt('drv_mod_dashboard')}
            aria-label={pt('drv_mod_dashboard')}
          >
            <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline">{pt('drv_mod_dashboard')}</span>
          </button>

          {/* Unified F5 New + F3 Undo Mode Controls */}
          <button
            type="button"
            disabled={!canCollectCash || newEntryMode}
            onClick={() => {
              if (!canCollectCash || newEntryMode) return;
              setActiveNav('new_collection');
              setNewEntryMode(true);
              showFeedback('ok', 'New Entry Mode Unlocked (F5)');
            }}
            className={`hidden xl:inline-flex ${getErpKeyBtnClass('f5New', canCollectCash && !newEntryMode)}`}
            title={newEntryMode ? ERP_ENTRY_LOCK_NOTICE : 'Press F5 for New Entry Mode'}
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>F5 {t('New')}</span>
          </button>
          <button
            type="button"
            disabled={!newEntryMode}
            onClick={() => {
              if (!newEntryMode) return;
              setNewEntryMode(false);
              showFeedback('ok', 'Returned to VIEW ONLY Mode');
            }}
            className={`hidden xl:inline-flex ${getErpKeyBtnClass('f3Undo', newEntryMode)}`}
            title="Press F3 to Undo & unlock Back"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>F3 {t('Undo')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (activeNav === 'notifications' && !notifPanelOpen) {
                if (canGoBack) handleNavBack();
                else setActiveNav('dashboard');
                return;
              }
              setNotifPanelOpen((v) => !v);
            }}
            aria-expanded={notifPanelOpen}
            aria-label={pt('notifications')}
            className={`relative w-8 h-8 rounded-lg border flex items-center justify-center touch-manipulation transition-colors ${
              notifPanelOpen
                ? 'bg-[#FCE7EF] text-[#7D1747] border-[#DFACC0] ring-2 ring-[#E9B7C8] dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-700'
                : 'bg-white/90 hover:bg-[#FDF0F5] text-[#5E1D3C] border-[#E6B8C8]/90 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700'
            }`}
            title={pt('notifications')}
          >
            <Bell className="w-4 h-4" />
            {unreadNotifCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-red-500 text-white text-[9.5px] font-black flex items-center justify-center">
                {unreadNotifCount}
              </span>
            )}
          </button>

          <select
            value={activeLang}
            onChange={(e) => handleSelectLanguage(e.target.value as Language)}
            className="h-8 rounded-lg bg-white dark:bg-slate-800 border border-[#E6B8C8] dark:border-slate-700 text-[11px] sm:text-xs font-bold px-1.5 sm:px-2 text-slate-900 dark:text-slate-100 max-w-[106px] sm:max-w-none focus:outline-none"
            aria-label={t('Display Language')}
          >
            <option value="en" className="text-slate-900">English (EN)</option>
            <option value="ar" className="text-slate-900">العربية (AR)</option>
            <option value="ne" className="text-slate-900">नेपाली (NE)</option>
            <option value="hi" className="text-slate-900">हिन्दी (HI)</option>
          </select>

          <button
            type="button"
            onClick={onToggleTheme}
            className="w-8 h-8 rounded-lg bg-white/90 hover:bg-[#FDF0F5] text-[#5E1D3C] border border-[#E6B8C8]/90 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700 flex items-center justify-center touch-manipulation"
            title={pt('toggle_theme')}
          >
            {themeMode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 pl-1 sm:pl-2 border-l border-[#E6B8C8]/80 dark:border-slate-700">
            <div className="hidden md:block text-right leading-tight">
              <div className="text-xs font-bold text-slate-900 dark:text-white">{currentUser.name}</div>
              <div className="text-[10px] text-[#7D1747] dark:text-rose-300">{currentUser.employeeCode || 'DRIVER'} • {branchScope.mode.toUpperCase()}</div>
            </div>
            <button
              type="button"
              onClick={() => setLogoutConfirmOpen(true)}
              className="h-8 inline-flex items-center gap-1.5 px-2 sm:px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-sm transition-colors touch-manipulation"
              title={pt('logout')}
              aria-label={pt('logout')}
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">{pt('logout')}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {/* Zero-lag Mobile Sidebar Backdrop (no backdrop-blur GPU stall) */}
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed top-14 inset-x-0 bottom-0 z-40 bg-slate-950/50 touch-none lg:hidden"
            aria-hidden="true"
          />
        )}

        {/* GPU-Composited Zero-Lag Pink-White Sidebar Navigation (16 Modules) */}
        <aside
          className={`fixed top-14 bottom-0 ${isRtl ? 'right-0' : 'left-0'} z-50 flex w-60 shrink-0 flex-col bg-gradient-to-b from-white via-[#FFF8FA] to-[#FDF1F5] dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 text-slate-800 dark:text-slate-100 border-r border-[#E9B7C8]/80 dark:border-slate-800 overflow-y-auto overscroll-contain touch-pan-y shadow-2xl lg:shadow-none transform-gpu will-change-transform transition-transform duration-150 ease-out lg:static lg:h-full lg:translate-x-0 ${
            mobileMenuOpen ? 'translate-x-0 pointer-events-auto' : isRtl ? 'translate-x-full pointer-events-none lg:pointer-events-auto' : '-translate-x-full pointer-events-none lg:pointer-events-auto'
          }`}
        >
          <div className="lg:hidden px-3 py-2.5 border-b border-[#E9B7C8]/70 dark:border-slate-800 bg-[#FFF5F9] dark:bg-slate-900/80 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-black uppercase tracking-wide text-slate-900 dark:text-white truncate">{pt('drv_portal_title')}</div>
              <div className="text-[10px] text-[#7D1747] dark:text-rose-300 truncate">{currentUser.name} • {branchScope.mode}</div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="shrink-0 w-7 h-7 rounded-lg bg-[#FCE7EF] hover:bg-[#F9D8E5] text-[#7D1747] border border-[#E2AFC3] dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-rose-200 dark:border-slate-700 flex items-center justify-center touch-manipulation"
              aria-label="Close Menu"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="p-3 space-y-1 flex-1">
            {navItems
              .filter((item) => !item.hidden)
              .map((item) => {
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors touch-manipulation ${
                      active
                        ? 'bg-[#FCE7EF] dark:bg-rose-950/60 text-[#7D1747] dark:text-rose-100 border-[#E2AFC3] dark:border-rose-700/70 font-extrabold shadow-2xs'
                        : 'text-slate-700 dark:text-slate-300 border-transparent hover:bg-[#FDF1F5] dark:hover:bg-slate-800/80 hover:text-[#7D1747] dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-red-500 text-white tabular-nums">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
          </div>

          <div className="p-3 border-t border-[#E9B7C8]/70 dark:border-slate-800 bg-white/75 dark:bg-slate-950/40 text-[11px] text-slate-600 dark:text-slate-300 space-y-1.5">
            <div className="flex items-center justify-between">
              <span>{t('Branch Access:')}</span>
              <span className="font-bold uppercase text-[#7D1747] dark:text-white">{branchScope.mode}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>{t('Authorized Branches:')}</span>
              <span className="font-bold text-[#7D1747] dark:text-white tabular-nums">{authorizedBranches.length}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setLogoutConfirmOpen(true);
              }}
              className="w-full mt-2 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" /> {pt('logout')}
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 min-h-0 p-3 sm:p-4 overflow-y-auto overscroll-y-contain space-y-4">
          {/* Status Toast */}
          {statusToast && (
            <div
              className={`rounded-xl px-4 py-2.5 text-xs font-bold flex items-center justify-between shadow-sm border ${
                statusToast.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-300 dark:bg-rose-950/50 dark:text-rose-200'
              }`}
            >
              <span>{statusToast.text}</span>
              <button type="button" onClick={() => setStatusToast(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Top Filter Bar: Branch Selector (Permission-Gated) + Date + Refresh */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                <Building2 className="w-4 h-4 text-[#8E335C] dark:text-rose-300" />
                <span>{t('Branch:')}</span>
              </div>
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                disabled={!branchScope.canSelectAll && authorizedBranches.length <= 1}
                className="max-w-full min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#C06C92]"
              >
                {branchScope.canSelectAll && (
                  <option value="ALL">
                    {branchScope.mode === 'all' ? t('All Branches (Full Access)') : `${t('All Authorized')} (${authorizedBranches.length})`}
                  </option>
                )}
                {authorizedBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.shopName || b.name} ({b.branchCode})
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1">
                <Calendar className="w-3.5 h-3.5 text-[#8E335C] dark:text-rose-300" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="bg-transparent text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => setTick((v) => v + 1)}
                className="p-1.5 rounded-lg bg-[#8E335C] hover:bg-[#78284C] text-white"
                title={t('Refresh Live Data')}
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-initial">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={t('Search branch / ref...')}
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-[#C06C92] w-full sm:w-48"
                />
              </div>
              {canCollectCash && (
                <button
                  type="button"
                  onClick={() => {
                    setNewEntryMode(true);
                    setActiveNav('new_collection');
                  }}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#8E335C] hover:bg-[#78284C] text-white text-xs font-bold shadow-sm"
                >
                  <PlusCircle className="w-3.5 h-3.5" /> {t('F5 New Entry')}
                </button>
              )}
            </div>
          </div>

          {/* ============================================================== */}
          {/* MODULE 1: DRIVER DASHBOARD (Matches reference layout + 3-step) */}
          {/* ============================================================== */}
          {activeNav === 'dashboard' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              {/* Left 8 Columns: KPIs + Workflow Table + Summary + Chart */}
              <div className="xl:col-span-8 space-y-4">
                {/* 4 Pastel KPI Cards */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="rounded-2xl p-3.5 bg-gradient-to-br from-[#FFF9FB] to-[#FCEFF4] dark:from-rose-950/40 dark:to-rose-950/30 border border-[#E6B8C8] dark:border-rose-800/60">
                    <div className="flex items-center gap-2 text-[#7D1747] dark:text-rose-300 text-xs font-bold">
                      <Building2 className="w-4 h-4" /> {t('Pending Collection')}
                    </div>
                    <div className="mt-2 text-lg sm:text-xl font-black text-[#5E1D3C] dark:text-rose-200 tabular-nums">
                      QAR {metrics.pendingCollectionAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[11px] font-semibold text-[#8E335C] dark:text-rose-300/80">
                      ({metrics.pendingCollectionCount} {t('Pending')})
                    </div>
                  </div>

                  <div className="rounded-2xl p-3.5 bg-gradient-to-br from-emerald-50 to-green-100/80 dark:from-emerald-950/40 dark:to-green-950/30 border border-emerald-200 dark:border-emerald-800/60">
                    <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                      <CheckCircle2 className="w-4 h-4" /> {t('Collected (Today)')}
                    </div>
                    <div className="mt-2 text-lg sm:text-xl font-black text-emerald-900 dark:text-emerald-200 tabular-nums">
                      QAR {metrics.collectedTodayAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[11px] font-semibold text-emerald-700/80 dark:text-emerald-300/80">
                      ({metrics.collectedTodayCount} {t('Records')})
                    </div>
                  </div>

                  <div className="rounded-2xl p-3.5 bg-gradient-to-br from-sky-50 to-blue-100/80 dark:from-sky-950/40 dark:to-blue-950/30 border border-blue-200 dark:border-blue-800/60">
                    <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300 text-xs font-bold">
                      <Send className="w-4 h-4" /> {t('Handover to Sup.')}
                    </div>
                    <div className="mt-2 text-lg sm:text-xl font-black text-blue-900 dark:text-blue-200 tabular-nums">
                      QAR {metrics.handoverCompletedAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[11px] font-semibold text-blue-700/80 dark:text-blue-300/80">
                      ({metrics.handoverPendingCount} {t('Awaiting')} / {metrics.handoverCompletedCount} {t('Done')})
                    </div>
                  </div>

                  <div className="rounded-2xl p-3.5 bg-gradient-to-br from-amber-50 to-yellow-100/80 dark:from-amber-950/40 dark:to-yellow-950/30 border border-amber-200 dark:border-amber-800/60">
                    <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 text-xs font-bold">
                      <Wallet className="w-4 h-4" /> {t('Cash in Hand')}
                    </div>
                    <div className="mt-2 text-lg sm:text-xl font-black text-amber-900 dark:text-amber-200 tabular-nums">
                      QAR {metrics.cashInHandAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[11px] font-semibold text-amber-800/80 dark:text-amber-300/80">
                      ({metrics.cashInHandCount} {t('Active Holds')})
                    </div>
                  </div>
                </div>

                {/* Tabbed Branch Cash Collection Table */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                  <div className="flex flex-wrap gap-1 p-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                    {(
                      [
                        { id: 'pending', label: `${t('Pending Collection')} (${pendingCollections.length})` },
                        { id: 'collected_today', label: `${t('Collected Today')} (${collectedTodayList.length})` },
                        { id: 'handover_pending', label: `${t('Handover Pending')} (${handoverPendingList.length})` },
                        { id: 'completed', label: `${t('Completed')} (${completedList.length})` },
                      ] as Array<{ id: DashboardTab; label: string }>
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setDashboardTab(tab.id)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                          dashboardTab === tab.id
                            ? 'bg-[#FCE7EF] text-[#7D1747] border-[#DFACC0] shadow-2xs dark:bg-rose-950/60 dark:text-rose-100 dark:border-rose-700'
                            : 'border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[740px] text-xs">
                      <thead className="bg-[#FDF2F6] dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        <tr>
                          <th className="px-3 py-2 text-left font-bold whitespace-nowrap">#</th>
                          <th className="px-3 py-2 text-left font-bold whitespace-nowrap">{t('Branch & Ref')}</th>
                          <th className="px-3 py-2 text-left font-bold whitespace-nowrap">{t('Closing Time')}</th>
                          <th className="px-3 py-2 text-right font-bold whitespace-nowrap">{t('Closing Amt')}</th>
                          <th className="px-3 py-2 text-right font-bold whitespace-nowrap">{t('Remaining')}</th>
                          <th className="px-3 py-2 text-center font-bold whitespace-nowrap">{t('Status')}</th>
                          <th className="px-3 py-2 text-right font-bold whitespace-nowrap">{t('Action')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {activeDashboardRows.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-slate-400 font-medium">
                              {t('No cash collection record in this tab.')}
                            </td>
                          </tr>
                        ) : (
                          activeDashboardRows.map((col, idx) => {
                            const bd = resolveClosingPaymentBreakdown(col, erpStore.dailyCashRecords);
                            return (
                              <tr
                                key={col.id}
                                onClick={() => setActiveCollectionId(col.id)}
                                className={`cursor-pointer transition-colors ${
                                  activeCollection?.id === col.id
                                    ? 'bg-[#FCEEF3]/85 dark:bg-rose-950/30'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                                }`}
                              >
                                <td className="px-3 py-2.5 font-bold text-slate-500">{idx + 1}</td>
                                <td className="px-3 py-2.5">
                                  <div className="font-bold text-slate-900 dark:text-white">{col.branchName}</div>
                                  <div className="text-[10px] text-slate-500 font-mono">
                                    {col.closingRefNumber} {col.collectionRefNumber ? `• ${col.collectionRefNumber}` : ''}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 tabular-nums">
                                  <div>{col.closingDate}</div>
                                  <div className="text-[10px] text-slate-400">{col.closingTime}</div>
                                </td>
                                <td className="px-3 py-2.5 text-right tabular-nums">
                                  <div className="font-extrabold text-slate-900 dark:text-white">
                                    {t('Cash')}: QAR {col.closingAmount.toFixed(2)}
                                  </div>
                                  <div className="text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                                    {t('ATM / Card')}: {bd.atmNet.toFixed(2)} • {t('DP / Bank')}: {bd.dpTotal.toFixed(2)}
                                  </div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                    {t('Total Sales')}: {bd.totalSales.toFixed(2)}
                                    {bd.creditUdhar > 0 ? ` • ${t('Credit / Udhar')}: ${bd.creditUdhar.toFixed(2)}` : ''}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-right font-bold tabular-nums text-rose-600 dark:text-rose-400">
                                  QAR {col.remainingPendingAmount.toFixed(2)}
                                </td>
                                <td className="px-3 py-2.5 text-center">{statusBadge(col.status)}</td>
                                <td className="px-3 py-2.5 text-right">
                                  <div className="inline-flex flex-wrap items-center justify-end gap-1">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openClosingSlipForCollection(col);
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-700 hover:bg-slate-800 text-white text-[11px] font-bold"
                                      title={t('View Closing Slip')}
                                    >
                                      <FileText className="w-3 h-3" /> {t('Closing Slip')}
                                    </button>
                                    {col.status === 'pending_collection' || col.status === 'partial_collected' ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActiveCollectionId(col.id);
                                          setReceivedInput(String(col.remainingPendingAmount));
                                        }}
                                        className="px-2.5 py-1 rounded-lg bg-[#8E335C] hover:bg-[#78284C] text-white text-[11px] font-bold"
                                      >
                                        {t('Collect Cash')}
                                      </button>
                                    ) : col.status === 'driver_received' ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActiveCollectionId(col.id);
                                        }}
                                        className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold"
                                      >
                                        {t('Handover')}
                                      </button>
                                    ) : col.voucherId ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openVoucherById(col.voucherId);
                                        }}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                                      >
                                        <Printer className="w-3 h-3" /> {t('Voucher')}
                                      </button>
                                    ) : (
                                      <span className="text-[11px] text-slate-400 font-semibold">{t('Pending Sup.')}</span>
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
                </div>

                {/* Bottom Row: My Cash Summary (Today) + Today's Collection Flow Chart */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-2.5">
                    <h3 className="text-sm font-extrabold text-[#7D1747] dark:text-rose-300 flex items-center gap-2">
                      <Wallet className="w-4 h-4" /> {t('My Cash Summary')} ({selectedDate})
                    </h3>
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                        <span className="text-slate-600 dark:text-slate-400 font-semibold">{t('Total Pending to Collect')}</span>
                        <span className="font-black tabular-nums">QAR {metrics.pendingCollectionAmount.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                        <span className="text-slate-600 dark:text-slate-400 font-semibold">{t('Collected Today')}</span>
                        <span className="font-black text-emerald-700 dark:text-emerald-400 tabular-nums">QAR {metrics.collectedTodayAmount.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                        <span className="text-slate-600 dark:text-slate-400 font-semibold">{t('Handed Over (Confirmed)')}</span>
                        <span className="font-black text-blue-700 dark:text-blue-400 tabular-nums">QAR {metrics.handoverCompletedAmount.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center px-3 py-2 rounded-xl bg-[#FDF2F6] dark:bg-rose-950/40 border border-[#E6B8C8] dark:border-rose-800">
                        <span className="font-extrabold text-[#7D1747] dark:text-rose-200">{t('Cash in Hand')}</span>
                        <span className="text-sm font-black text-[#5E1D3C] dark:text-rose-100 tabular-nums">QAR {metrics.cashInHandAmount.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between">
                    <h3 className="text-sm font-extrabold text-[#7D1747] dark:text-rose-300 flex items-center gap-2 mb-3">
                      <BarChart3 className="w-4 h-4" /> {t("Today's Collection Flow")}
                    </h3>
                    <div className="grid grid-cols-4 gap-3 items-end h-36 pt-4">
                      {[
                        { label: t('To Collect'), value: metrics.pendingCollectionAmount + metrics.collectedTodayAmount, color: 'bg-[#B55983]' },
                        { label: t('Collected'), value: metrics.collectedTodayAmount, color: 'bg-emerald-500' },
                        { label: t('Handover'), value: metrics.handoverCompletedAmount, color: 'bg-blue-500' },
                        { label: t('In Hand'), value: metrics.cashInHandAmount, color: 'bg-amber-500' },
                      ].map((bar) => {
                        const pct = Math.max(8, Math.round((bar.value / flowMax) * 100));
                        return (
                          <div key={bar.label} className="flex flex-col items-center gap-1 h-full justify-end">
                            <span className="text-[10px] font-bold tabular-nums text-slate-600 dark:text-slate-300">
                              {bar.value >= 1000 ? `${(bar.value / 1000).toFixed(1)}K` : bar.value.toFixed(0)}
                            </span>
                            <div className="w-full max-w-[44px] bg-slate-100 dark:bg-slate-800 rounded-t-lg h-24 flex items-end overflow-hidden">
                              <div className={`w-full ${bar.color} rounded-t-lg transition-all`} style={{ height: `${pct}%` }} />
                            </div>
                            <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400">{bar.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Right 4 Columns: 3-Step Interactive Cash Collection & Handover Panel */}
              <div className="xl:col-span-4 space-y-4">
                {/* 3-Step Workflow Stepper */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                  <div className="bg-gradient-to-r from-[#FDF1F5] to-[#F8E2EB] dark:from-slate-800 dark:to-slate-900 text-[#7D1747] dark:text-rose-200 border-b border-[#E6B8C8] dark:border-slate-700 px-4 py-2.5 flex items-center justify-between">
                    <span className="text-sm font-extrabold flex items-center gap-2">
                      <HandCoins className="w-4 h-4" /> {t('Cash Collection Workflow')}
                    </span>
                    <ArrowRight className="w-4 h-4 opacity-80" />
                  </div>
                  <div className="p-4">
                    <div className="grid grid-cols-3 gap-2 text-center">
                      {[
                        { step: 1, title: t('Collect'), sub: t('(from Branch)') },
                        { step: 2, title: t('Handover'), sub: t('(to Supervisor)') },
                        { step: 3, title: t('Completed'), sub: t('(Auto Voucher)') },
                      ].map((s) => {
                        const done = workflowStepIndex > s.step;
                        const current = workflowStepIndex === s.step;
                        return (
                          <div key={s.step} className="flex flex-col items-center">
                            <div
                              className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-black ${
                                done
                                  ? 'bg-emerald-500 text-white'
                                  : current
                                  ? 'bg-[#8E335C] text-white ring-4 ring-[#F7DCE6] dark:ring-rose-900'
                                  : 'bg-slate-200 dark:bg-slate-700 text-slate-500'
                              }`}
                            >
                              {done ? '✓' : s.step}
                            </div>
                            <div className="mt-1 text-xs font-extrabold">{s.title}</div>
                            <div className="text-[10px] text-slate-500">{s.sub}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Current Collection Details Card */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                  <div className="bg-gradient-to-r from-[#FDF1F5] to-[#F8E2EB] dark:from-slate-800 dark:to-slate-900 text-[#7D1747] dark:text-rose-200 border-b border-[#E6B8C8] dark:border-slate-700 px-4 py-2.5 text-sm font-extrabold">
                    {t('Current Collection Details')}
                  </div>
                  {!activeCollection ? (
                    <div className="p-5 text-center text-xs text-slate-400">
                      {t('Select a Branch Closing or press F5 to create a new Cash Entry.')}
                    </div>
                  ) : (
                    <div className="p-4 space-y-3 text-xs">
                      <div className="space-y-1.5 border-b border-slate-100 dark:border-slate-800 pb-3">
                        <div className="flex justify-between">
                          <span className="text-slate-500 font-semibold">{t('Branch')}</span>
                          <span className="font-extrabold">{activeCollection.branchName}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500 font-semibold">{t('Closing Ref / Date')}</span>
                          <span className="font-bold tabular-nums">
                            {activeCollection.closingRefNumber} • {activeCollection.closingDate}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500 font-semibold">{t('Salesman')}</span>
                          <span className="font-semibold">{activeCollection.salesmanName}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500 font-semibold">{t('Closing Amount')}</span>
                          <span className="font-black text-slate-900 dark:text-white tabular-nums">
                            QAR {activeCollection.closingAmount.toFixed(2)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500 font-semibold">{t('Already Collected')}</span>
                          <span className="font-bold text-emerald-600 tabular-nums">
                            QAR {activeCollection.driverReceivedAmount.toFixed(2)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500 font-semibold">{t('Remaining Pending')}</span>
                          <span className="font-black text-rose-600 tabular-nums">
                            QAR {activeCollection.remainingPendingAmount.toFixed(2)}
                          </span>
                        </div>
                      </div>

                      {/* Full Daily Cash Closing Slip Breakdown (Cash + ATM + DP + Credit + Total) */}
                      {(() => {
                        const bd = resolveClosingPaymentBreakdown(activeCollection, erpStore.dailyCashRecords);
                        return (
                          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/70 p-3 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                                <FileText className="w-3.5 h-3.5 text-[#8E335C] dark:text-rose-300" /> {t('Closing Slip Breakdown')}
                              </span>
                              <button
                                type="button"
                                onClick={() => openClosingSlipForCollection(activeCollection)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-900 dark:bg-[#8E335C] dark:hover:bg-[#78284C] text-white text-[10.5px] font-bold"
                              >
                                <Printer className="w-3 h-3" /> {t('View Closing Slip')}
                              </button>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                              <div className="rounded-lg bg-white dark:bg-slate-900 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700">
                                <div className="text-[10px] text-slate-500">{t('Total Sales')}</div>
                                <div className="font-black text-slate-900 dark:text-white tabular-nums">
                                  QAR {bd.totalSales.toFixed(2)}
                                </div>
                              </div>
                              <div className="rounded-lg bg-emerald-50/80 dark:bg-emerald-950/30 px-2.5 py-1.5 border border-emerald-200 dark:border-emerald-800">
                                <div className="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold">{t('Cash (To Collect)')}</div>
                                <div className="font-black text-emerald-800 dark:text-emerald-200 tabular-nums">
                                  QAR {bd.cashAmount.toFixed(2)}
                                </div>
                              </div>
                              <div className="rounded-lg bg-cyan-50/80 dark:bg-cyan-950/30 px-2.5 py-1.5 border border-cyan-200 dark:border-cyan-800">
                                <div className="text-[10px] text-cyan-700 dark:text-cyan-300 font-bold">{t('ATM / Card')}</div>
                                <div className="font-black text-cyan-800 dark:text-cyan-200 tabular-nums">
                                  QAR {bd.atmNet.toFixed(2)}
                                </div>
                                {bd.atmGross > 0 && Math.abs(bd.atmGross - bd.atmNet) > 0.009 && (
                                  <div className="text-[9.5px] text-cyan-700/80 dark:text-cyan-300/80 tabular-nums">
                                    {t('ATM Gross')}: {bd.atmGross.toFixed(2)}
                                  </div>
                                )}
                              </div>
                              <div className="rounded-lg bg-indigo-50/80 dark:bg-indigo-950/30 px-2.5 py-1.5 border border-indigo-200 dark:border-indigo-800">
                                <div className="text-[10px] text-indigo-700 dark:text-indigo-300 font-bold">{t('DP / Bank & Dues')}</div>
                                <div className="font-black text-indigo-800 dark:text-indigo-200 tabular-nums">
                                  QAR {bd.dpTotal.toFixed(2)}
                                </div>
                                {(bd.bankTransfer > 0 || bd.customerDues > 0) && (
                                  <div className="text-[9.5px] text-indigo-700/80 dark:text-indigo-300/80 tabular-nums">
                                    {t('Bank Transfer')}: {bd.bankTransfer.toFixed(2)} • {t('Customer Dues')}: {bd.customerDues.toFixed(2)}
                                  </div>
                                )}
                              </div>
                              <div className="rounded-lg bg-amber-50/80 dark:bg-amber-950/30 px-2.5 py-1.5 border border-amber-200 dark:border-amber-800">
                                <div className="text-[10px] text-amber-800 dark:text-amber-300 font-bold">{t('Credit / Udhar')}</div>
                                <div className="font-black text-amber-900 dark:text-amber-200 tabular-nums">
                                  QAR {bd.creditUdhar.toFixed(2)}
                                </div>
                              </div>
                              <div className="rounded-lg bg-slate-900 dark:bg-slate-700 px-2.5 py-1.5 text-white">
                                <div className="text-[10px] text-slate-300 font-bold">{t('Total (Cash + ATM + DP)')}</div>
                                <div className="font-black tabular-nums">
                                  QAR {bd.combinedCashAtmDp.toFixed(2)}
                                </div>
                              </div>
                            </div>
                            {(bd.cashReturn > 0 || bd.totalExpenses > 0 || bd.teaExpenses > 0) && (
                              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-200 dark:border-slate-700 tabular-nums">
                                {bd.cashReturn > 0 && <span>{t('Cash Return')}: -QAR {bd.cashReturn.toFixed(2)}</span>}
                                {bd.teaExpenses > 0 && <span>{t('Tea / Tip')}: -QAR {bd.teaExpenses.toFixed(2)}</span>}
                                {bd.totalExpenses > 0 && <span>{t('Cash Expenses')}: -QAR {bd.totalExpenses.toFixed(2)}</span>}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {(activeCollection.status === 'pending_collection' || activeCollection.status === 'partial_collected') && (
                        <div className="space-y-2.5">
                          <div>
                            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                              {t('Received Amount (QAR) — Full or Partial')}
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max={activeCollection.remainingPendingAmount}
                              value={receivedInput}
                              onChange={(e) => setReceivedInput(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-black tabular-nums focus:outline-none focus:ring-2 focus:ring-[#C06C92]"
                            />
                          </div>
                          <div>
                            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">{t('Remarks')}</label>
                            <input
                              type="text"
                              value={collectionRemarks}
                              onChange={(e) => setCollectionRemarks(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#C06C92]"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleConfirmCollection(activeCollection)}
                            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-sm flex items-center justify-center gap-1.5"
                          >
                            <CheckCircle2 className="w-4 h-4" /> {t('Confirm Collection')}
                          </button>
                        </div>
                      )}

                      {roundMoney(activeCollection.driverReceivedAmount - activeCollection.supervisorReceivedAmount) > 0.009 &&
                        (activeCollection.status === 'driver_received' || activeCollection.status === 'partial_collected') && (
                          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                            <div className="rounded-lg bg-[#FDF2F6] dark:bg-rose-950/30 border border-[#E6B8C8] dark:border-rose-800 px-3 py-2 font-bold text-[#7D1747] dark:text-rose-200">
                              {t('Next: Handover to Supervisor')} (QAR {roundMoney(activeCollection.driverReceivedAmount - activeCollection.supervisorReceivedAmount).toFixed(2)})
                            </div>
                            <select
                              value={selectedSupervisorId}
                              onChange={(e) => setSelectedSupervisorId(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold"
                            >
                              {supervisors.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name} ({s.employeeCode || s.role})
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={handoverNotes}
                              onChange={(e) => setHandoverNotes(e.target.value)}
                              placeholder={t('Handover notes (optional)...')}
                              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => handleSubmitHandover(activeCollection)}
                              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs flex items-center justify-center gap-1.5"
                            >
                              <Send className="w-4 h-4" /> {t('Request Handover to Supervisor')}
                            </button>
                          </div>
                        )}

                      {activeCollection.status === 'handover_pending' && (
                        <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 p-3 text-indigo-800 dark:text-indigo-200 font-semibold flex items-center gap-2">
                          <Hourglass className="w-4 h-4 shrink-0" />
                          <span>
                            {t('Pending Supervisor Confirmation')}: {activeCollection.handoverTargetSupervisorName || t('Supervisor:')}
                          </span>
                        </div>
                      )}

                      {activeCollection.voucherId && (
                        <button
                          type="button"
                          onClick={() => openVoucherById(activeCollection.voucherId)}
                          className="w-full py-2.5 rounded-xl bg-[#8E335C] hover:bg-[#78284C] text-white font-extrabold text-xs flex items-center justify-center gap-1.5"
                        >
                          <Printer className="w-4 h-4" /> {t('Print / View Cash Voucher')} ({activeCollection.voucherNumber})
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* MODULE 2 & 3: ASSIGNED BRANCHES / ALL BRANCHES */}
          {/* ============================================================== */}
          {(activeNav === 'assigned_branches' || activeNav === 'all_branches') && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-extrabold">
                    {activeNav === 'all_branches' ? t('All Authorized Branches') : t('My Assigned Branches')}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {t('Branch Access Mode:')} <strong className="uppercase text-[#7D1747] dark:text-rose-300">{branchScope.mode}</strong>
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {branchSummaryRows.map((row) => (
                  <div
                    key={row.branch.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 hover:border-[#DFACC0] transition-colors space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-extrabold text-sm">{row.branch.shopName || row.branch.name}</div>
                        <div className="text-[11px] text-slate-500">{row.branch.branchCode} • {row.branch.address || 'Qatar'}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBranchId(row.branch.id);
                          setActiveNav('dashboard');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#8E335C] hover:bg-[#78284C] text-white text-[11px] font-bold"
                      >
                        {t('Open')}
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <div>
                        <div className="text-[10px] text-slate-500">{t('Pending')}</div>
                        <div className="font-black text-rose-600 tabular-nums">QAR {row.totalPending.toFixed(0)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">{t('Collected')}</div>
                        <div className="font-black text-emerald-600 tabular-nums">QAR {row.totalCollected.toFixed(0)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">{t('Handed Over')}</div>
                        <div className="font-black text-blue-600 tabular-nums">QAR {row.totalHandedOver.toFixed(0)}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* MODULE 4: NEW CASH COLLECTION (F5 GATED) */}
          {/* ============================================================== */}
          {activeNav === 'new_collection' && (
            <div className="max-w-xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-extrabold">{t('New Cash Collection Entry')}</h2>
                  <p className="text-xs text-slate-500">{t('Default mode is VIEW ONLY. Press F5 to unlock entry form.')}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!canCollectCash || newEntryMode}
                    onClick={() => {
                      if (!canCollectCash || newEntryMode) return;
                      setNewEntryMode(true);
                    }}
                    className={getErpKeyBtnClass('f5New', canCollectCash && !newEntryMode)}
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    {t('Press F5 to Unlock')}
                  </button>
                  <button
                    type="button"
                    disabled={!newEntryMode}
                    onClick={() => setNewEntryMode(false)}
                    className={getErpKeyBtnClass('f3Undo', newEntryMode)}
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    F3 {t('Undo')}
                  </button>
                </div>
              </div>

              {!newEntryMode ? (
                <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-3">
                  <Lock className="w-5 h-5 shrink-0" />
                  <div>
                    <p className="font-bold">{t('Portal is in VIEW ONLY Mode')}</p>
                    <p>{t('Press F5 on your keyboard or click "Press F5 to Unlock" above to create a new Cash Collection entry.')}</p>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleManualNewCollection} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-bold mb-1">{t('Authorized Branch *')}</label>
                    <select
                      value={manualBranchId}
                      onChange={(e) => setManualBranchId(e.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
                    >
                      {authorizedBranches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.shopName || b.name} ({b.branchCode})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold mb-1">{t('Cash Closing Amount (QAR) *')}</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={manualAmount}
                        onChange={(e) => setManualAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-bold mb-1">{t('Salesman Name *')}</label>
                      <input
                        type="text"
                        required
                        value={manualSalesman}
                        onChange={(e) => setManualSalesman(e.target.value)}
                        placeholder={t('Salesman')}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold mb-1">{t('Remarks / Notes')}</label>
                    <textarea
                      rows={2}
                      value={manualRemarks}
                      onChange={(e) => setManualRemarks(e.target.value)}
                      placeholder={t('Remarks')}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setNewEntryMode(false)}
                      className={getErpKeyBtnClass('f3Undo', newEntryMode)}
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      {t('Cancel (F3)')}
                    </button>
                    <button
                      type="submit"
                      disabled={!canCollectCash || !newEntryMode}
                      className={getErpKeyBtnClass('savePost', canCollectCash && newEntryMode)}
                    >
                      {t('Save Cash Entry')}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* MODULES 5–11: COLLECTION QUEUES & HANDOVER LISTS */}
          {/* ============================================================== */}
          {(activeNav === 'pending_collection' ||
            activeNav === 'cash_received' ||
            activeNav === 'cash_in_hand' ||
            activeNav === 'handover_to_supervisor' ||
            activeNav === 'pending_confirmation' ||
            activeNav === 'completed_handover' ||
            activeNav === 'daily_history') && (() => {
            const titleMap: Record<string, string> = {
              pending_collection: 'Pending Cash Collection (Branch Closings & COD)',
              cash_received: 'Cash Received from Branch (All Partial & Full Receipts)',
              cash_in_hand: 'Cash in Hand (Un-submitted Driver Cash)',
              handover_to_supervisor: 'Cash Handover to Supervisor',
              pending_confirmation: 'Pending Supervisor Confirmation',
              completed_handover: 'Completed Cash Handover & Auto Vouchers',
              daily_history: 'Daily Collection History',
            };
            const listMap: Record<string, BranchCashCollection[]> = {
              pending_collection: pendingCollections,
              cash_received: scopedCollections.filter((c) => c.driverReceivedAmount > 0),
              cash_in_hand: cashInHandList,
              handover_to_supervisor: cashInHandList,
              pending_confirmation: handoverPendingList,
              completed_handover: completedList,
              daily_history: scopedCollections,
            };
            const rows = listMap[activeNav] || [];

            return (
              <div className="space-y-4">
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h2 className="text-sm font-extrabold">{t(titleMap[activeNav])}</h2>
                    <span className="text-xs font-bold text-slate-500">{rows.length} {t('Records')}</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[820px] text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        <tr>
                          <th className="px-3 py-2 text-left whitespace-nowrap">{t('Ref / Date')}</th>
                          <th className="px-3 py-2 text-left whitespace-nowrap">{t('Branch')}</th>
                          <th className="px-3 py-2 text-left whitespace-nowrap">{t('Salesman')}</th>
                          <th className="px-3 py-2 text-right whitespace-nowrap">{t('Closing')}</th>
                          <th className="px-3 py-2 text-right whitespace-nowrap">{t('Collected')}</th>
                          <th className="px-3 py-2 text-right whitespace-nowrap">{t('Remaining')}</th>
                          <th className="px-3 py-2 text-right whitespace-nowrap">{t('Sup. Recv')}</th>
                          <th className="px-3 py-2 text-center whitespace-nowrap">{t('Status')}</th>
                          <th className="px-3 py-2 text-right whitespace-nowrap">{t('Action')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {rows.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                              {t('No records found.')}
                            </td>
                          </tr>
                        ) : (
                          rows.map((col) => {
                            const bd = resolveClosingPaymentBreakdown(col, erpStore.dailyCashRecords);
                            return (
                              <tr key={col.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                <td className="px-3 py-2.5">
                                  <div className="font-mono font-bold">{col.closingRefNumber}</div>
                                  <div className="text-[10px] text-slate-400">{col.closingDate} • {col.closingTime}</div>
                                </td>
                                <td className="px-3 py-2.5 font-bold">{col.branchName}</td>
                                <td className="px-3 py-2.5">{col.salesmanName}</td>
                                <td className="px-3 py-2.5 text-right tabular-nums">
                                  <div className="font-bold">QAR {col.closingAmount.toFixed(2)}</div>
                                  <div className="text-[10px] text-cyan-700 dark:text-cyan-300">
                                    {t('ATM / Card')}: {bd.atmNet.toFixed(2)} • {t('DP / Bank')}: {bd.dpTotal.toFixed(2)}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {t('Total Sales')}: {bd.totalSales.toFixed(2)}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-right font-bold text-emerald-600 tabular-nums">QAR {col.driverReceivedAmount.toFixed(2)}</td>
                                <td className="px-3 py-2.5 text-right font-bold text-rose-600 tabular-nums">QAR {col.remainingPendingAmount.toFixed(2)}</td>
                                <td className="px-3 py-2.5 text-right font-bold text-blue-600 tabular-nums">QAR {col.supervisorReceivedAmount.toFixed(2)}</td>
                                <td className="px-3 py-2.5 text-center">{statusBadge(col.status)}</td>
                                <td className="px-3 py-2.5 text-right">
                                  <div className="inline-flex flex-wrap items-center justify-end gap-1">
                                    <button
                                      type="button"
                                      onClick={() => openClosingSlipForCollection(col)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-700 hover:bg-slate-800 text-white text-[11px] font-bold"
                                      title={t('View Closing Slip')}
                                    >
                                      <FileText className="w-3 h-3" /> {t('Closing Slip')}
                                    </button>
                                    {(col.status === 'pending_collection' || col.status === 'partial_collected') && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveCollectionId(col.id);
                                          setReceivedInput(String(col.remainingPendingAmount));
                                          setActiveNav('dashboard');
                                        }}
                                        className="px-2.5 py-1 rounded-lg bg-[#8E335C] hover:bg-[#78284C] text-white text-[11px] font-bold"
                                      >
                                        {t('Collect')}
                                      </button>
                                    )}
                                    {(col.status === 'driver_received' || col.status === 'partial_collected') &&
                                      roundMoney(col.driverReceivedAmount - col.supervisorReceivedAmount) > 0.009 && (
                                      <button
                                        type="button"
                                        onClick={() => handleSubmitHandover(col)}
                                        className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-bold"
                                      >
                                        {t('Submit Handover')}
                                      </button>
                                    )}
                                    {col.voucherId && (
                                      <button
                                        type="button"
                                        onClick={() => openVoucherById(col.voucherId)}
                                        className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold"
                                      >
                                        {t('Voucher')}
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
                </div>

                {/* Also show Customer COD Invoice Collection Tasks in Pending / Handover views */}
                {(activeNav === 'pending_collection' || activeNav === 'handover_to_supervisor') && scopedCodTasks.length > 0 && (
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-extrabold text-sm">
                      {t('Customer Invoice COD Tasks')} ({scopedCodTasks.length})
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[640px] text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800">
                          <tr>
                            <th className="px-3 py-2 text-left">{t('Task # / Invoice')}</th>
                            <th className="px-3 py-2 text-left">{t('Branch')}</th>
                            <th className="px-3 py-2 text-left">{t('Customer')}</th>
                            <th className="px-3 py-2 text-right">{t('Amount')}</th>
                            <th className="px-3 py-2 text-center">{t('Status')}</th>
                            <th className="px-3 py-2 text-right">{t('Action')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {scopedCodTasks.map((cod) => (
                            <tr key={cod.id}>
                              <td className="px-3 py-2 font-mono font-bold">{cod.taskNumber} / {cod.invoiceNumber}</td>
                              <td className="px-3 py-2">{cod.branchName}</td>
                              <td className="px-3 py-2">{cod.customerName}</td>
                              <td className="px-3 py-2 text-right font-bold tabular-nums">QAR {cod.collectionAmount.toFixed(2)}</td>
                              <td className="px-3 py-2 text-center uppercase font-bold">{cod.status.replace(/_/g, ' ')}</td>
                              <td className="px-3 py-2 text-right">
                                {cod.status === 'assigned' && (
                                  <button
                                    type="button"
                                    onClick={() => handleCodCollect(cod)}
                                    className="px-2.5 py-1 rounded bg-[#8E335C] hover:bg-[#78284C] text-white text-[11px] font-bold"
                                  >
                                    {t('Collect COD')}
                                  </button>
                                )}
                                {cod.status === 'cash_collected' && (
                                  <button
                                    type="button"
                                    onClick={() => handleCodSubmit(cod)}
                                    className="px-2.5 py-1 rounded bg-blue-600 text-white text-[11px] font-bold"
                                  >
                                    {t('Handover COD')}
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* ============================================================== */}
          {/* MODULE 12: BRANCH-WISE COLLECTION */}
          {/* ============================================================== */}
          {activeNav === 'branch_wise' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-extrabold text-sm">
                {t('Branch-wise Collection Summary')}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800">
                    <tr>
                      <th className="px-3 py-2 text-left">{t('Branch')}</th>
                      <th className="px-3 py-2 text-right">{t('Entries')}</th>
                      <th className="px-3 py-2 text-right">{t('Total Closing')}</th>
                      <th className="px-3 py-2 text-right">{t('Driver Collected')}</th>
                      <th className="px-3 py-2 text-right">{t('Remaining Pending')}</th>
                      <th className="px-3 py-2 text-right">{t('Supervisor Confirmed')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {branchSummaryRows.map((r) => (
                      <tr key={r.branch.id}>
                        <td className="px-3 py-2.5 font-bold">{r.branch.shopName || r.branch.name}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.count}</td>
                        <td className="px-3 py-2.5 text-right font-bold tabular-nums">QAR {r.totalClosing.toFixed(2)}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-emerald-600 tabular-nums">QAR {r.totalCollected.toFixed(2)}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-rose-600 tabular-nums">QAR {r.totalPending.toFixed(2)}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-blue-600 tabular-nums">QAR {r.totalHandedOver.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* MODULE 13: NOTIFICATIONS (CLEAR STEP BADGES & 1-TAP ACTIONS) */}
          {/* ============================================================== */}
          {activeNav === 'notifications' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[#8E335C] dark:text-rose-300" /> {t('Real-Time Notifications')} ({myNotifications.length})
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {t('Tap any button below to collect cash, submit handover, or view a voucher.')}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {unreadNotifCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void erpStore.markAllNotificationsReadForUser(currentUser)}
                      className="px-3 py-1.5 rounded-lg bg-[#8E335C] hover:bg-[#78284C] text-white text-xs font-bold"
                    >
                      {t('Mark All Read')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => (canGoBack ? handleNavBack() : setActiveNav('dashboard'))}
                    aria-label={t('Close')}
                    title={t('Close')}
                    className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-700 hover:text-rose-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-rose-950/60 flex items-center justify-center border border-slate-200 dark:border-slate-700 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="space-y-2.5">
                {myNotifications.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">{t('No notifications yet.')}</p>
                ) : (
                  myNotifications.slice(0, 40).map((n) => {
                    const titleLower = String(n.title || '').toLowerCase();
                    const amt = Number(n.amount || 0);
                    const isVoucher = titleLower.includes('voucher') || titleLower.includes('cv-');
                    const isReceived = titleLower.includes('cash received') || titleLower.includes('srv-');
                    const isClosing = titleLower.includes('closing') || n.type === 'daily_cash_closing';
                    const matchedVoucher = isVoucher
                      ? erpStore.dailyCashVouchers.find((v) => v.id === n.targetRecordId || titleLower.includes(v.voucherNumber.toLowerCase()))
                      : undefined;

                    const badge = isVoucher
                      ? t('Voucher Issued')
                      : isReceived
                      ? t('Supervisor Received')
                      : isClosing
                      ? t('Branch Cash Ready')
                      : t('Update');
                    const badgeCls = isVoucher
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
                      : isReceived
                      ? 'bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-200'
                      : isClosing
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
                    const borderCls = isVoucher
                      ? 'border-l-4 border-l-emerald-500'
                      : isReceived
                      ? 'border-l-4 border-l-purple-500'
                      : isClosing
                      ? 'border-l-4 border-l-amber-500'
                      : 'border-l-4 border-l-[#8E335C]';

                    return (
                      <div
                        key={n.id}
                        className={`rounded-xl border p-3 text-xs ${borderCls} ${
                          isNotifRead(n)
                            ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                            : 'border-[#E6B8C8] dark:border-rose-800 bg-[#FFF9FB] dark:bg-rose-950/25'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${badgeCls}`}>
                              {badge}
                            </span>
                            {!isNotifRead(n) && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9.5px] font-black uppercase">
                                {t('NEW')}
                              </span>
                            )}
                            {amt > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-[10.5px] font-black tabular-nums">
                                QAR {amt.toFixed(2)}
                              </span>
                            )}
                          </div>
                          <span className="text-[10.5px] text-slate-400 whitespace-nowrap tabular-nums">
                            {new Date(n.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <div className="font-extrabold text-slate-900 dark:text-white leading-snug">
                          {formatNotificationTitle(n.title, activeLang)}
                        </div>
                        <p className="mt-1 text-slate-700 dark:text-slate-300 leading-relaxed">
                          {formatNotificationText(n.message, activeLang)}
                        </p>
                        <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
                          {!isNotifRead(n) && (
                            <button
                              type="button"
                              onClick={() => void erpStore.markNotificationRead(n.id, currentUser.name, currentUser.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold"
                            >
                              {t('Mark Read')}
                            </button>
                          )}
                          {isVoucher ? (
                            <button
                              type="button"
                              onClick={() => {
                                void erpStore.markNotificationRead(n.id, currentUser.name, currentUser.id);
                                if (matchedVoucher) setPreviewVoucher(matchedVoucher);
                                else setActiveNav('completed_handover');
                              }}
                              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1"
                            >
                              {t('Open Voucher')} <ArrowRight className="w-3 h-3" />
                            </button>
                          ) : isClosing ? (
                            <button
                              type="button"
                              onClick={() => {
                                void erpStore.markNotificationRead(n.id, currentUser.name, currentUser.id);
                                setActiveNav('pending_collection');
                              }}
                              className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1"
                            >
                              {t('Collect Cash')} <ArrowRight className="w-3 h-3" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* MODULE 14: REPORTS */}
          {/* ============================================================== */}
          {activeNav === 'reports' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold">{t('Driver Collection Reports')}</h2>
                  <p className="text-xs text-slate-500">{t('Export full daily/branch collection & voucher history to Excel or print.')}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleExportReportExcel}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    <FileSpreadsheet className="w-4 h-4" /> {t('Export Excel (.xlsx)')}
                  </button>
                  {scopedVouchers[0] && (
                    <button
                      type="button"
                      onClick={() => setPreviewVoucher(scopedVouchers[0])}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#8E335C] hover:bg-[#78284C] text-white text-xs font-bold"
                    >
                      <Printer className="w-4 h-4" /> {t('Print Latest Voucher (F8)')}
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
                  <div className="text-slate-500">{t('Total Records')}</div>
                  <div className="text-lg font-black tabular-nums">{scopedCollections.length}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
                  <div className="text-slate-500">{t('Total Collected')}</div>
                  <div className="text-lg font-black text-emerald-600 tabular-nums">
                    QAR {roundMoney(scopedCollections.reduce((s, c) => s + c.driverReceivedAmount, 0)).toFixed(2)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
                  <div className="text-slate-500">{t('Total Confirmed')}</div>
                  <div className="text-lg font-black text-blue-600 tabular-nums">
                    QAR {roundMoney(scopedCollections.reduce((s, c) => s + c.supervisorReceivedAmount, 0)).toFixed(2)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
                  <div className="text-slate-500">{t('Vouchers Issued')}</div>
                  <div className="text-lg font-black text-[#8E335C] dark:text-rose-300 tabular-nums">{scopedVouchers.length}</div>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* PRESERVED LEGACY MODULE: WARRANTY PICKUPS */}
          {/* ============================================================== */}
          {activeNav === 'warranty_pickups' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
              <h2 className="text-sm font-extrabold flex items-center gap-2">
                <Package className="w-4 h-4 text-[#8E335C] dark:text-rose-300" /> {t('Assigned Warranty Pickups')} ({myWarrantyTasks.length})
              </h2>
              {myWarrantyTasks.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">{t('No Warranty Pickups assigned.')}</p>
              ) : (
                <div className="space-y-2">
                  {myWarrantyTasks.map((w) => (
                    <div key={w.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <div className="font-bold">{w.warrantyRefNumber} • {w.productName} ({w.brandName})</div>
                        <div className="text-slate-500">{w.branchName} • {t('Customer')}: {w.customerName} ({w.customerPhone})</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold uppercase text-[10px]">
                          {w.status.replace(/_/g, ' ')}
                        </span>
                        {w.status === 'assigned_to_driver' && (
                          <button
                            type="button"
                            onClick={() => {
                              erpStore
                                .driverUpdateWarrantyTask(w.id, 'collect', { notes: 'Collected via Driver Portal' }, currentUser)
                                .then(() => showFeedback('ok', `Warranty ${w.warrantyRefNumber} marked collected.`))
                                .catch((err) => showFeedback('err', err instanceof Error ? err.message : 'Warranty collect failed'));
                            }}
                            className="px-2.5 py-1 rounded bg-[#8E335C] hover:bg-[#78284C] text-white font-bold"
                          >
                            {t('Mark Collected')}
                          </button>
                        )}
                        {w.status === 'collected_by_driver' && (
                          <button
                            type="button"
                            onClick={() => {
                              erpStore
                                .driverUpdateWarrantyTask(w.id, 'submit', { notes: 'Submitted via Driver Portal' }, currentUser)
                                .then(() => showFeedback('ok', `Warranty ${w.warrantyRefNumber} submitted to Supervisor.`))
                                .catch((err) => showFeedback('err', err instanceof Error ? err.message : 'Warranty submit failed'));
                            }}
                            className="px-2.5 py-1 rounded bg-blue-600 text-white font-bold"
                          >
                            {t('Submit to Supervisor')}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* MODULE 15: PROFILE AND SETTINGS */}
          {/* ============================================================== */}
          {activeNav === 'profile_settings' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3 text-xs">
                <h2 className="text-sm font-extrabold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#8E335C] dark:text-rose-300" /> {t('Driver Profile & Permissions')}
                </h2>
                <div className="space-y-1.5">
                  <div className="flex justify-between"><span>{t('Name:')}</span><strong>{currentUser.name}</strong></div>
                  <div className="flex justify-between"><span>{t('Employee Code:')}</span><strong>{currentUser.employeeCode || '—'}</strong></div>
                  <div className="flex justify-between"><span>{t('Role:')}</span><strong className="uppercase">{currentUser.role}</strong></div>
                  <div className="flex justify-between"><span>{t('Branch Access Mode:')}</span><strong className="uppercase text-[#7D1747] dark:text-rose-300">{branchScope.mode}</strong></div>
                  <div className="flex justify-between"><span>{t('Authorized Branches:')}</span><strong>{authorizedBranches.map((b) => b.name).join(', ') || '—'}</strong></div>
                  <div className="flex justify-between"><span>{t('Collect Cash Permission:')}</span><strong>{canCollectCash ? t('Allowed') : t('Restricted')}</strong></div>
                  <div className="flex justify-between"><span>{t('Handover Permission:')}</span><strong>{canSubmitHandover ? t('Allowed') : t('Restricted')}</strong></div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3 text-xs">
                <h2 className="text-sm font-extrabold flex items-center gap-2">
                  <Settings className="w-4 h-4 text-[#8E335C] dark:text-rose-300" /> {t('Keyboard Shortcuts & Display')}
                </h2>
                <div className="space-y-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                  <div className="font-bold text-slate-700 dark:text-slate-300">{t('Display Language')}</div>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'en', label: 'English' },
                        { id: 'ar', label: 'العربية' },
                        { id: 'ne', label: 'नेपाली' },
                        { id: 'hi', label: 'हिन्दी' },
                      ] as Array<{ id: Language; label: string }>
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectLanguage(item.id)}
                        className={`px-3 py-2 rounded-lg text-xs font-extrabold border transition-colors ${
                          activeLang === item.id
                            ? 'bg-[#FCE7EF] text-[#7D1747] border-[#DFACC0] shadow-2xs dark:bg-rose-950/60 dark:text-rose-100 dark:border-rose-700'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#DFACC0]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800"><strong>F5</strong> — {t('Unlock New Cash Entry')}</div>
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800"><strong>F8</strong> — {t('Print Cash Voucher')}</div>
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800"><strong>F3 / Esc</strong> — {t('Return to View Only')}</div>
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800"><strong>Eye</strong> — {t('Default View Only Mode')}</div>
                </div>
                <div className="flex items-center gap-2 pt-2">
                  <Eye className="w-4 h-4 text-slate-500" />
                  <span className="text-slate-600 dark:text-slate-300">
                    {t('Offline-First Auto Sync Active')} ({erpStore.isOnline ? t('Online') : t('Offline Queue Mode')})
                  </span>
                </div>
                {!erpStore.isOnline && (
                  <div className="rounded-lg bg-amber-50 border border-amber-300 p-2 text-amber-800 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4" />
                    <span>{t('Offline Mode — Entries are safely saved locally and will sync when internet returns.')}</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Full Daily Cash Closing Slip Modal (Cash, ATM/Card, DP/Bank, Credit/Udhar, Expenses, A4/Thermal Print) */}
      {closingSlipPayload && (
        <CashClosingPrintModal
          data={closingSlipPayload}
          currentUser={currentUser}
          onClose={() => setClosingSlipPayload(null)}
        />
      )}

      {/* Compact Toggleable Notification Popup Panel (Click Bell / X / Outside / Esc / Action to Close) */}
      {notifPanelOpen && (
        <>
          <div
            className="fixed inset-0 z-[54] bg-slate-950/25"
            onClick={() => setNotifPanelOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-label={t('Real-Time Notifications')}
            className="fixed top-14 right-2 sm:right-4 z-[55] w-[calc(100vw-1rem)] max-w-md max-h-[78vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
          >
            <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#FDF1F5] to-[#F8E2EB] dark:from-slate-800 dark:to-slate-900 text-[#7D1747] dark:text-rose-200 border-b border-[#E6B8C8] dark:border-slate-700 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 text-[#8E335C] dark:text-rose-300 shrink-0" />
                <span className="text-xs font-extrabold truncate">
                  {t('Real-Time Notifications')} ({myNotifications.length})
                </span>
                {unreadNotifCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                    {unreadNotifCount}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {unreadNotifCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void erpStore.markAllNotificationsReadForUser(currentUser)}
                    className="px-2 py-1 rounded-md bg-white/90 hover:bg-white text-[#7D1747] border border-[#E2AFC3] dark:bg-slate-700 dark:hover:bg-slate-600 dark:text-slate-100 dark:border-slate-600 text-[10.5px] font-bold"
                  >
                    {t('Mark All Read')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifPanelOpen(false)}
                  aria-label={t('Close')}
                  title={t('Close')}
                  className="w-7 h-7 rounded-lg bg-white/90 hover:bg-rose-100 text-[#7D1747] hover:text-rose-700 border border-[#E2AFC3] dark:bg-slate-700 dark:hover:bg-rose-900/60 dark:text-slate-100 dark:border-slate-600 flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5 space-y-2">
              {myNotifications.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">{t('No notifications yet.')}</p>
              ) : (
                myNotifications.slice(0, 30).map((n) => {
                  const titleLower = String(n.title || '').toLowerCase();
                  const amt = Number(n.amount || 0);
                  const isVoucher = titleLower.includes('voucher') || titleLower.includes('cv-');
                  const isReceived = titleLower.includes('cash received') || titleLower.includes('srv-');
                  const isClosing = titleLower.includes('closing') || n.type === 'daily_cash_closing';
                  const matchedVoucher = isVoucher
                    ? erpStore.dailyCashVouchers.find((v) => v.id === n.targetRecordId || titleLower.includes(v.voucherNumber.toLowerCase()))
                    : undefined;
                  const badge = isVoucher
                    ? t('Voucher Issued')
                    : isReceived
                    ? t('Supervisor Received')
                    : isClosing
                    ? t('Branch Cash Ready')
                    : t('Update');
                  const badgeCls = isVoucher
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
                    : isReceived
                    ? 'bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-200'
                    : isClosing
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
                  const borderCls = isVoucher
                    ? 'border-l-4 border-l-emerald-500'
                    : isReceived
                    ? 'border-l-4 border-l-purple-500'
                    : isClosing
                    ? 'border-l-4 border-l-amber-500'
                    : 'border-l-4 border-l-[#8E335C]';

                  const handleClick = () => {
                    void erpStore.markNotificationRead(n.id, currentUser.name, currentUser.id);
                    setNotifPanelOpen(false);
                    if (isVoucher) {
                      if (matchedVoucher) setPreviewVoucher(matchedVoucher);
                      else setActiveNav('completed_handover');
                    } else if (isClosing) {
                      setActiveNav('pending_collection');
                    }
                  };

                  return (
                    <div
                      key={n.id}
                      onClick={handleClick}
                      className={`cursor-pointer rounded-xl border p-2.5 text-xs transition-colors hover:border-[#DFACC0] ${borderCls} ${
                        isNotifRead(n)
                          ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                          : 'border-[#E6B8C8] dark:border-rose-800 bg-[#FFF9FB] dark:bg-rose-950/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 mb-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-extrabold ${badgeCls}`}>
                            {badge}
                          </span>
                          {!isNotifRead(n) && (
                            <span className="px-1 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black uppercase">
                              {t('NEW')}
                            </span>
                          )}
                          {amt > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-black tabular-nums">
                              QAR {amt.toFixed(2)}
                            </span>
                          )}
                        </div>
                        <span className="text-[9.5px] text-slate-400 whitespace-nowrap tabular-nums">
                          {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <div className="font-bold text-[11.5px] text-slate-900 dark:text-white leading-snug">
                        {formatNotificationTitle(n.title, activeLang)}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-snug">
                        {formatNotificationText(n.message, activeLang)}
                      </p>
                      {(isVoucher || isClosing) && (
                        <div className="mt-2 flex justify-end">
                          <span className={`px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold inline-flex items-center gap-1 text-white ${isVoucher ? 'bg-emerald-600' : 'bg-amber-600'}`}>
                            {isVoucher ? t('Open Voucher') : t('Collect Cash')} <ArrowRight className="w-3 h-3" />
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 text-xs">
              <button
                type="button"
                onClick={() => {
                  setNotifPanelOpen(false);
                  setActiveNav('notifications');
                }}
                className="text-[#7D1747] dark:text-rose-300 font-bold hover:underline"
              >
                {t('View All')} ({myNotifications.length})
              </button>
              <button
                type="button"
                onClick={() => setNotifPanelOpen(false)}
                className="px-3 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 font-bold text-[11px] inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" /> {t('Close')}
              </button>
            </div>
          </div>
        </>
      )}

      {/* Official Bilingual & Accounting Cash Receipt Voucher Print/PDF/Excel Modal */}
      <OfficialCashVoucherModal
        voucher={previewVoucher}
        settings={erpStore.settings}
        branch={
          previewVoucher
            ? erpStore.branches.find((b) => b.id === previewVoucher.branchId) || null
            : null
        }
        currentUser={currentUser}
        onClose={() => setPreviewVoucher(null)}
      />

      {/* Reliable In-App Logout Confirmation Modal (works on mobile, desktop, iframe & Electron) */}
      {logoutConfirmOpen && (
        <div className="fixed inset-0 z-[60] bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center shrink-0">
                <LogOut className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">{pt('logout')}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {currentUser.name} ({currentUser.employeeCode || 'DRIVER'})
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {t('Logout from Driver Cash Collection Portal?')}
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t('Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLogoutConfirmOpen(false);
                  onLogout();
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
              >
                <LogOut className="w-3.5 h-3.5" /> {pt('logout')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
