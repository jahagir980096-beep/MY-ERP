import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Smartphone,
  Watch,
  Wrench,
  TrendingUp,
  TrendingDown,
  Wallet,
  Shield,
  ShieldCheck,
  Lock,
  Power,
  FileText,
  Truck,
  AlertTriangle,
  Eye,
  EyeOff,
  Layers,
  PlusCircle,
  Calendar,
  Building2,
  ArrowRight,
  Users,
  Filter,
  ClipboardCheck,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Coins,
} from 'lucide-react';
import { erpStore } from '../services/erpStore';
import { isNoStockServiceCategory } from '../utils/categoryIsolation';
import { EmployeeUser, ModuleId } from '../types/erp';
import { isAdminRole, isSuperAdmin, isReadOnlySupervisor, canViewProfitAndCost } from '../services/security';
import { useLanguage } from '../i18n/LanguageContext';
import { isDateInQatarRange, shiftYmdDate } from '../utils/qatarDate';
import { useShopTodayYmd } from '../hooks/useShopToday';
import { UnifiedAddProductModal } from './UnifiedAddProductModal';
import { MASKED_COST_TEXT, useCostVisibility } from '../contexts/CostVisibilityContext';
import { CostVisibilityToggleButton, TotalSaleProfitToggleButton } from './CostVisibilityControls';
import { LiveClockBadge } from './LiveClockBadge';
import {
  addMoney,
  computeSalesReturnPnlImpact,
  isOperatingExpenseCashOut,
  roundMoney,
  subMoney,
} from '../utils/moneyMath';
import { buildBranchViewKey, getViewState, saveViewState } from '../utils/viewStateRegistry';

interface DashboardViewProps {
  currentUser: EmployeeUser;
  onNavigate: (module: ModuleId) => void;
  onOpenBranch?: (branchId: string) => void;
  onOpenShopMoneyExcess?: (branchId: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  currentUser,
  onNavigate,
  onOpenBranch,
  onOpenShopMoneyExcess,
}) => {
  const { t, tr, isRtl } = useLanguage();
  const isSuper = isSuperAdmin(currentUser.role);
  const isAdmin = isAdminRole(currentUser.role);
  const isAdminOverview = isAdmin && !erpStore.openedBranchId;
  const canToggleSales = isAdmin;
  const isSupervisor = isReadOnlySupervisor(currentUser.role);
  const { isCostRevealed, isTotalSaleProfitVisible } = useCostVisibility();
  const canSeeProfit = canViewProfitAndCost(currentUser, erpStore.settings.hideProfitFromStaff, erpStore.customRoles);
  const canSeeTotalSaleProfit = canSeeProfit && isTotalSaleProfitVisible;
  const canAccessWarranty = !(
    currentUser.role === 'salesman' &&
    erpStore.settings.salesmanWarrantyCollectionEnabled === false
  );
  const todayStr = useShopTodayYmd();
  const yesterdayStr = shiftYmdDate(todayStr, -1);
  const prevTodayRef = useRef(todayStr);

  const [datePreset, setDatePreset] = useState<'today' | 'yesterday' | 'day' | 'week' | 'month' | 'custom'>('today');
  const [selectedDay, setSelectedDay] = useState<string>(todayStr);
  const [customFrom, setCustomFrom] = useState<string>(todayStr);
  const [customTo, setCustomTo] = useState<string>(todayStr);
  const [branchFilter, setBranchFilter] = useState<string>(erpStore.activeBranchId || 'ALL');
  const [showAddProductModal, setShowAddProductModal] = useState<boolean>(false);
  const dashboardRootRef = useRef<HTMLDivElement>(null);
  const dashboardViewKey = buildBranchViewKey(
    erpStore.activeBranchId || 'ALL',
    isAdminOverview ? 'dashboard_overview' : 'dashboard_branch'
  );

  // Restore exact clicked card focus & scroll position when returning Back to Dashboard
  useLayoutEffect(() => {
    const saved = getViewState(dashboardViewKey);
    if (!saved) return;
    const applyRestore = () => {
      const root = dashboardRootRef.current;
      if (!root) return;
      const scroller = root.closest('main');
      if (scroller && saved.scrollTop > 0) {
        scroller.scrollTop = saved.scrollTop;
      }
      if (saved.selectedKey && !showAddProductModal) {
        const idx = Number(saved.selectedKey);
        const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
        const targetBtn = Number.isInteger(idx) && idx >= 0 && idx < buttons.length ? buttons[idx] : null;
        if (targetBtn) {
          try {
            targetBtn.focus({ preventScroll: true });
          } catch {
            // ignore
          }
        }
      }
    };
    applyRestore();
    const rafId = window.requestAnimationFrame(applyRestore);
    return () => window.cancelAnimationFrame(rafId);
  }, [dashboardViewKey, showAddProductModal]);

  const handleDashboardClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    const root = dashboardRootRef.current;
    if (!root) return;
    const btn = (e.target as HTMLElement | null)?.closest('button');
    if (!btn || !root.contains(btn)) return;
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
    const idx = buttons.indexOf(btn);
    if (idx < 0) return;
    const scroller = root.closest('main');
    saveViewState(dashboardViewKey, {
      selectedKey: String(idx),
      scrollTop: scroller ? scroller.scrollTop : 0,
    });
  };

  const handleDashboardKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (showAddProductModal) return;
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const target = e.target as HTMLElement | null;
    if (!target || target.tagName !== 'BUTTON') return;
    const root = dashboardRootRef.current;
    if (!root) return;
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
    const idx = buttons.indexOf(target as HTMLButtonElement);
    if (idx < 0) return;
    e.preventDefault();
    const nextIdx =
      e.key === 'ArrowDown'
        ? Math.min(buttons.length - 1, idx + 1)
        : Math.max(0, idx - 1);
    const nextBtn = buttons[nextIdx];
    if (nextBtn) {
      nextBtn.focus({ preventScroll: true });
      nextBtn.scrollIntoView({ block: 'nearest' });
      const scroller = root.closest('main');
      saveViewState(dashboardViewKey, {
        selectedKey: String(nextIdx),
        scrollTop: scroller ? scroller.scrollTop : 0,
      });
    }
  };

  // Auto-roll over to the new calendar day when midnight passes while viewing live Today
  useEffect(() => {
    const prevToday = prevTodayRef.current;
    if (prevToday !== todayStr) {
      prevTodayRef.current = todayStr;
      if (datePreset === 'today' || selectedDay === prevToday) {
        setSelectedDay(todayStr);
      }
      if (customFrom === prevToday) setCustomFrom(todayStr);
      if (customTo === prevToday) setCustomTo(todayStr);
    }
  }, [todayStr, datePreset, selectedDay, customFrom, customTo]);

  // Keep Admin Overview branch dropdown synchronized with top-header active branch selection
  useEffect(() => {
    if (!isAdmin) return;
    setBranchFilter(erpStore.activeBranchId || 'ALL');
  }, [isAdmin, erpStore.activeBranchId]);

  const { dateFrom, dateTo } = useMemo(() => {
    if (datePreset === 'today') return { dateFrom: todayStr, dateTo: todayStr };
    if (datePreset === 'yesterday') {
      return { dateFrom: yesterdayStr, dateTo: yesterdayStr };
    }
    if (datePreset === 'day') {
      const target = selectedDay || todayStr;
      return { dateFrom: target, dateTo: target };
    }
    if (datePreset === 'week') {
      return { dateFrom: shiftYmdDate(todayStr, -6), dateTo: todayStr };
    }
    if (datePreset === 'month') {
      return { dateFrom: `${todayStr.slice(0, 7)}-01`, dateTo: todayStr };
    }
    return { dateFrom: customFrom || todayStr, dateTo: customTo || todayStr };
  }, [datePreset, selectedDay, customFrom, customTo, todayStr, yesterdayStr]);

  const periodDisplayLabel = dateFrom === dateTo ? dateFrom : `${dateFrom} → ${dateTo}`;

  const pickSpecificDay = (ymd: string) => {
    const clean = ymd || todayStr;
    setSelectedDay(clean);
    setCustomFrom(clean);
    setCustomTo(clean);
    if (clean === todayStr) setDatePreset('today');
    else if (clean === yesterdayStr) setDatePreset('yesterday');
    else setDatePreset('day');
  };

  const stepDay = (delta: number) => {
    const base = dateFrom === dateTo ? dateFrom : selectedDay || todayStr;
    pickSpecificDay(shiftYmdDate(base, delta));
  };

  const {
    scopedSales,
    scopedPurchases,
    scopedMobiles,
    scopedWatches,
    scopedServiceParts,
    scopedServiceJobs,
    periodSalesCount,
    periodPurchasesCount,
    periodServiceJobsCount,
    liveDrawer,
    todaySales,
    todayPurchases,
    periodCashReceived,
    cashBalance,
    totalExpenses,
    customerDues,
    supplierDues,
    mobileInStock,
    mobileValue,
    watchStockCount,
    watchValue,
    servicePartsCount,
    servicePartsValue,
    totalInventoryValue,
    lowStockCount,
    mobileSalesTotal,
    watchSalesTotal,
    serviceRevenueTotal,
    netProfit,
    twoMonth,
    pendingDriverCount,
    pendingDriverCash,
    supervisorCashReceived,
    warrantyPendingCount,
    pendingDailyClosingCount,
  } = useMemo(() => {
    const inRange = (d?: unknown, fallbackTs?: unknown) =>
      isDateInQatarRange(d, dateFrom, dateTo, fallbackTs);
    const _scopedSales = erpStore.filterByBranch(erpStore.sales).filter((s) => s.status === 'posted' && !s.isDeleted);
    const _scopedPurchases = erpStore.filterByBranch(erpStore.purchases).filter((p) => p.status === 'posted' && !p.isDeleted);
    const _scopedCashbook = erpStore.filterByBranch(erpStore.cashbook).filter((c) => !c.isDeleted);
    const _scopedMobiles = erpStore.filterByBranch(erpStore.mobilePhones);
    const _scopedWatches = erpStore.filterByBranch(erpStore.watches);
    const _scopedServiceParts = erpStore.filterByBranch(erpStore.accessories);
    const _scopedServiceJobs = erpStore.filterByBranch(erpStore.serviceJobs);
    const _scopedDailyCash = erpStore.filterByBranch(erpStore.dailyCashRecords);
    const _scopedDriverCollections = erpStore.filterByBranch(erpStore.driverCollections);
    const _scopedDriverTasks = erpStore.filterByBranch(erpStore.driverCollectionTasks);
    const _scopedWarranties = erpStore.filterByBranch(erpStore.warrantyCollectionTasks);

    // Strictly scope drawer records to the active selected date/range (never carry over a prior day's drawer)
    const _periodDailyCash = _scopedDailyCash.filter((r) => inRange(r.date, r.openedAt));
    const _activeDailyCash =
      _periodDailyCash.find((r) => r.status === 'pending') ||
      _periodDailyCash[0];

    const _liveDrawer = erpStore.computeLiveCashSummary(
      dateFrom,
      erpStore.activeBranchId === 'ALL'
        ? undefined
        : dateFrom === dateTo
        ? (_activeDailyCash?.openingCash ?? 0)
        : undefined,
      erpStore.activeBranchId,
      dateTo
    );

    const _periodSales = _scopedSales.filter((s) => inRange(s.saleDate, s.createdAt));
    const _periodPurchases = _scopedPurchases.filter((p) => inRange(p.purchaseDate, p.createdAt));
    const _periodServiceJobs = _scopedServiceJobs.filter((j) => inRange(j.serviceDate, j.createdAt) && j.status !== 'Cancelled');
    const _todaySales = _periodSales.reduce((sum, s) => sum + s.grandTotal, 0);
    const _todayPurchases = _periodPurchases.reduce((sum, p) => sum + p.totalAmount, 0);
    const _periodCashbook = _scopedCashbook.filter((c) => inRange(c.date, c.createdAt));
    const _periodCashReceived = _periodCashbook
      .filter((c) => c.type === 'cash_in')
      .reduce((sum, c) => sum + c.amount, 0);

    const _scopedSalesReturns = erpStore.filterByBranch(erpStore.salesReturns);
    const _periodSalesReturns = _scopedSalesReturns.filter((r) => inRange(r.returnDate, r.createdAt));

    // Strictly date-scoped net cashbook & operating expenses (zero prior-day carryover)
    let _cashBalance = 0;
    let _totalExpenses = 0;
    _periodCashbook.forEach((entry) => {
      if (entry.type === 'cash_in') _cashBalance = addMoney(_cashBalance, entry.amount);
      else {
        _cashBalance = subMoney(_cashBalance, entry.amount);
        if (isOperatingExpenseCashOut(entry)) {
          _totalExpenses = addMoney(_totalExpenses, entry.amount);
        }
      }
    });

    let _customerDues = 0;
    let _supplierDues = 0;
    erpStore
      .getBranchCustomers(erpStore.activeBranchId)
      .forEach((p) => {
        if (p.currentBalance > 0) _customerDues += p.currentBalance;
      });
    erpStore
      .getBranchSuppliers(erpStore.activeBranchId)
      .forEach((p) => {
        const bal = erpStore.getBranchPartyBalance(p.id, erpStore.activeBranchId);
        if (bal < 0) _supplierDues += Math.abs(bal);
      });

    const _mobileInStock = _scopedMobiles.filter((m) => m.status === 'in_stock');
    const _mobileValue = _mobileInStock.reduce((s, m) => s + m.sellingPrice, 0);

    const _watchStockCount = _scopedWatches.reduce((s, w) => s + w.stock, 0);
    const _watchValue = _scopedWatches.reduce((s, w) => s + w.stock * w.sellingPrice, 0);

    const _physicalServiceParts = _scopedServiceParts.filter((a) => !isNoStockServiceCategory(a.category, a.noStockServiceWork));
    const _servicePartsCount = _physicalServiceParts.reduce((s, a) => s + a.stock, 0);
    const _servicePartsValue = _physicalServiceParts.reduce((s, a) => s + a.stock * a.sellingPrice, 0);

    const _totalInventoryValue = _mobileValue + _watchValue + _servicePartsValue;

    const _lowStockCount =
      _scopedWatches.filter((w) => w.stock <= w.minStockAlert).length +
      _physicalServiceParts.filter((a) => a.stock <= a.minStockAlert).length;

    const _mobileSalesTotal = _periodSales
      .filter((s) => s.type === 'mobile')
      .reduce((sum, s) => sum + s.grandTotal, 0);
    const _watchSalesTotal = _periodSales
      .filter((s) => s.type === 'watch')
      .reduce((sum, s) => sum + s.grandTotal, 0);
    const _serviceRevenueTotal =
      _periodServiceJobs.reduce((sum, j) => sum + j.totalAmount, 0) +
      _periodSales.filter((s) => s.type === 'service' || s.type === 'accessory' || s.type === 'no_stock_service').reduce((sum, s) => sum + s.grandTotal, 0);

    const _grossSalesProfit = roundMoney(
      _periodSales.reduce((sum, sale) => sum + erpStore.getSaleNetProfit(sale), 0)
    );
    const _returnPnlImpact = computeSalesReturnPnlImpact(_periodSalesReturns);
    const _totalSalesProfit = subMoney(_grossSalesProfit, _returnPnlImpact.profitReduction);
    const _serviceProfit = roundMoney(
      _periodServiceJobs.reduce((s, j) => s + (j.totalAmount - j.partsCost), 0)
    );
    const _rechargeCashEntries = _periodCashbook.filter(
      (c) => c.type === 'cash_in' && (c.category === 'recharge_daily_profit' || c.category === 'recharge_monthly_closing')
    );
    const _rechargeProfit = roundMoney(
      _rechargeCashEntries.reduce(
        (s, c) => s + Number(c.rechargeProfitTotal ?? c.amount ?? 0),
        0
      )
    );
    const _netProfit = subMoney(addMoney(_totalSalesProfit, _serviceProfit, _rechargeProfit), _totalExpenses);

    const _twoMonth = erpStore.getTwoMonthComparison();
    const _pendingDriverCount = _scopedDriverCollections.filter((d) => d.status === 'pending' && inRange(d.collectionDate, d.createdAt)).length +
      _scopedDriverTasks.filter((t) => ['assigned_to_driver', 'collected_by_driver', 'submitted_to_supervisor', 'challan_created'].includes(t.status) && inRange(t.createdAt)).length;
    const _pendingDriverCash = _scopedDriverCollections
      .filter((d) => d.status === 'pending' && inRange(d.collectionDate, d.createdAt))
      .reduce((s, d) => s + (d.totalCashCollected || d.expectedCollection || 0), 0) +
      _scopedDriverTasks
        .filter((t) => ['assigned_to_driver', 'collected_by_driver', 'submitted_to_supervisor', 'challan_created'].includes(t.status) && inRange(t.createdAt))
        .reduce((s, t) => s + (t.collectedCash || t.collectionAmount || 0), 0);
    const _supervisorCashReceived = _scopedDriverCollections
      .filter((d) => d.status === 'verified' && inRange(d.collectionDate, d.createdAt))
      .reduce((s, d) => s + (d.actualAmountReceived || 0), 0) +
      _scopedDriverTasks
        .filter((t) => (t.status === 'challan_approved' || t.status === 'received_confirmed') && inRange(t.confirmedAt || t.createdAt))
        .reduce((s, t) => s + (t.physicalCashReceived || 0), 0);
    const _warrantyPendingCount = _scopedWarranties.filter((w) => w.status !== 'completed').length;
    const _pendingDailyClosingCount = _periodDailyCash.filter((r) => r.status === 'pending').length;

    return {
      scopedSales: _scopedSales,
      scopedPurchases: _scopedPurchases,
      scopedMobiles: _scopedMobiles,
      scopedWatches: _scopedWatches,
      scopedServiceParts: _scopedServiceParts,
      scopedServiceJobs: _scopedServiceJobs,
      periodSalesCount: _periodSales.length,
      periodPurchasesCount: _periodPurchases.length,
      periodServiceJobsCount: _periodServiceJobs.length,
      liveDrawer: _liveDrawer,
      todaySales: _todaySales,
      todayPurchases: _todayPurchases,
      periodCashReceived: _periodCashReceived,
      cashBalance: _cashBalance,
      totalExpenses: _totalExpenses,
      customerDues: _customerDues,
      supplierDues: _supplierDues,
      mobileInStock: _mobileInStock,
      mobileValue: _mobileValue,
      watchStockCount: _watchStockCount,
      watchValue: _watchValue,
      servicePartsCount: _servicePartsCount,
      servicePartsValue: _servicePartsValue,
      totalInventoryValue: _totalInventoryValue,
      lowStockCount: _lowStockCount,
      mobileSalesTotal: _mobileSalesTotal,
      watchSalesTotal: _watchSalesTotal,
      serviceRevenueTotal: _serviceRevenueTotal,
      netProfit: _netProfit,
      twoMonth: _twoMonth,
      pendingDriverCount: _pendingDriverCount,
      pendingDriverCash: _pendingDriverCash,
      supervisorCashReceived: _supervisorCashReceived,
      warrantyPendingCount: _warrantyPendingCount,
      pendingDailyClosingCount: _pendingDailyClosingCount,
    };
  }, [
    erpStore.storeVersion,
    erpStore.activeBranchId,
    erpStore.sales,
    erpStore.purchases,
    erpStore.cashbook,
    erpStore.mobilePhones,
    erpStore.watches,
    erpStore.accessories,
    erpStore.serviceJobs,
    erpStore.dailyCashRecords,
    erpStore.driverCollections,
    erpStore.driverCollectionTasks,
    erpStore.warrantyCollectionTasks,
    erpStore.parties,
    dateFrom,
    dateTo,
    todayStr,
  ]);

  const handleToggleDepartment = (dept: 'mobile' | 'watch' | 'service' | 'global') => {
    if (!canToggleSales || isSupervisor) return;
    const current =
      dept === 'global'
        ? erpStore.settings.globalSalesEnabled
        : dept === 'mobile'
        ? erpStore.settings.mobileSalesEnabled
        : dept === 'watch'
        ? erpStore.settings.watchSalesEnabled
        : erpStore.settings.serviceSalesEnabled;
    erpStore.toggleDepartmentSales(dept, !current, currentUser.role, currentUser.name);
  };

  const handleToggleProfitPrivacy = () => {
    if (!isSuper || isSupervisor) return;
    erpStore.updateSettings(
      { hideProfitFromStaff: !erpStore.settings.hideProfitFromStaff },
      currentUser.name,
      currentUser.role
    );
  };

  const accessibleBranches = useMemo(() => {
    return erpStore.getAuthorizedBranches(currentUser);
  }, [erpStore.storeVersion, erpStore.branches, currentUser]);

  const branchSalesReport = useMemo(() => {
    const allowedIds = new Set(accessibleBranches.map((b) => b.id));
    return erpStore
      .getBranchWiseSalesAndCollectionReport(dateFrom, dateTo, branchFilter)
      .filter((row) => allowedIds.has(row.branchId));
  }, [erpStore.storeVersion, accessibleBranches, dateFrom, dateTo, branchFilter, erpStore.sales, erpStore.parties, erpStore.employees]);

  const consolidatedOverview = useMemo(() => {
    return branchSalesReport.reduce(
      (acc, row) => ({
        invoiceCount: acc.invoiceCount + row.invoiceCount,
        totalSales: acc.totalSales + row.totalSales,
        cashCollected: acc.cashCollected + row.cashCollected,
        cardBankOther: acc.cardBankOther + row.cardBankOther,
        pendingCustomerCollections: acc.pendingCustomerCollections + row.pendingCustomerCollections,
      }),
      {
        invoiceCount: 0,
        totalSales: 0,
        cashCollected: 0,
        cardBankOther: 0,
        pendingCustomerCollections: 0,
      }
    );
  }, [branchSalesReport]);

  if (isAdminOverview) {
    return (
      <div
        ref={dashboardRootRef}
        onClickCapture={handleDashboardClickCapture}
        onKeyDown={handleDashboardKeyDown}
        className="space-y-4 min-w-0"
      >
        {/* 1. ADMIN BRANCH MANAGEMENT HEADER & FILTERS */}
        <div className="p-4 liquid-glass-surface liquid-card-reveal rounded-2xl border space-y-3 min-w-0">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-md bg-cyan-50/85 dark:bg-cyan-950/75 border border-cyan-300/80 dark:border-cyan-700/60 text-cyan-700 dark:text-cyan-300 text-[10px] font-mono font-bold uppercase">
                  {t('Admin Branch Management Mode')}
                </span>
                <span className="px-2.5 py-0.5 rounded-md bg-white/70 dark:bg-slate-800/75 border border-slate-300/70 dark:border-slate-700/70 text-slate-700 dark:text-slate-300 text-[10px] font-bold">
                  {t('Select a branch to enter POS, Purchase, Stock & Accounts')}
                </span>
                <LiveClockBadge variant="dashboard" />
              </div>
              <h1 className="text-xl font-black text-slate-900 dark:text-white mt-1.5 tracking-tight break-words">
                {erpStore.settings.shopNameEn} — {t('Branch Management & Consolidated Summary')}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('Active Branches')}: <span className="font-mono font-bold text-cyan-700 dark:text-cyan-300">{accessibleBranches.length}</span> · {t('Currency')}:{' '}
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 ltr-keep">{erpStore.settings.currency}</span> · {t('Period')}:{' '}
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200 ltr-keep">{periodDisplayLabel}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('branch_management')}
                className="flex items-center gap-1.5 px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white font-black text-xs rounded-xl shadow liquid-glass-btn-press"
              >
                <Building2 className="w-4 h-4" />
                <span>{t('Manage Branches')}</span>
              </button>
              {!isSupervisor && (
                <button
                  type="button"
                  onClick={() => setShowAddProductModal(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 liquid-glass-control border border-cyan-200/80 dark:border-slate-700 text-cyan-700 dark:text-cyan-300 font-bold text-xs rounded-xl liquid-glass-btn-press"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>{tr.addProduct}</span>
                </button>
              )}
              {erpStore.getShopMoneyAccessPermissionsForUser(currentUser).view && (
                <button
                  type="button"
                  onClick={() => onNavigate('shop_money_access')}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs rounded-xl shadow liquid-glass-btn-press"
                >
                  <Coins className="w-4 h-4" />
                  <span>{tr.nav.shop_money_access || t('Shop Money Access')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="flex items-center gap-1.5 px-3.5 py-2.5 liquid-glass-control border text-slate-800 dark:text-slate-200 font-bold text-xs rounded-xl liquid-glass-btn-press"
              >
                <TrendingUp className="w-4 h-4" />
                <span>{t('Consolidated Reports')}</span>
              </button>
            </div>
          </div>

          {/* Date-Wise & Branch-Wise Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1 font-bold text-slate-600 dark:text-slate-400 mr-1">
                <Calendar className="w-3.5 h-3.5" /> {t('Date Filter')}:
              </span>
              <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-1 py-0.5">
                <button
                  type="button"
                  onClick={() => stepDay(-1)}
                  title={t('Previous Day')}
                  className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                >
                  <ChevronLeft className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
                </button>
                <input
                  type="date"
                  value={dateFrom === dateTo ? dateFrom : selectedDay}
                  onChange={(e) => pickSpecificDay(e.target.value)}
                  className="bg-transparent text-slate-900 dark:text-slate-200 font-mono font-bold text-xs focus:outline-none ltr-keep"
                />
                <button
                  type="button"
                  onClick={() => stepDay(1)}
                  title={t('Next Day')}
                  className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                >
                  <ChevronRight className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
                </button>
              </div>
              {[
                { id: 'today', label: tr.today },
                { id: 'yesterday', label: tr.yesterday },
                { id: 'week', label: t('This Week') },
                { id: 'month', label: t('This Month') },
                { id: 'custom', label: t('Custom Range') },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    if (p.id === 'today') pickSpecificDay(todayStr);
                    else if (p.id === 'yesterday') pickSpecificDay(yesterdayStr);
                    else setDatePreset(p.id as any);
                  }}
                  className={`px-3 py-1 rounded-lg font-bold border transition ${
                    datePreset === p.id
                      ? 'bg-cyan-600 text-white border-cyan-600'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {p.label}
                </button>
              ))}
              {datePreset === 'custom' && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs"
                  />
                  <span>→</span>
                  <input
                    type="date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1 font-bold text-slate-600 dark:text-slate-400">
                <Filter className="w-3.5 h-3.5" /> {t('Branch')}:
              </span>
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs"
              >
                <option value="ALL">{tr.allBranches} ({accessibleBranches.length})</option>
                {accessibleBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.branchCode})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* 2. CONSOLIDATED BRANCH TOTALS STRIP */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-4 rounded-2xl liquid-glass-card liquid-card-reveal liquid-stagger-1 border min-w-0">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider block">
              {t('Total Sales (All Filtered Branches)')}
            </span>
            <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono tabular-nums mt-1 break-words ltr-keep">
              {erpStore.formatMoney(consolidatedOverview.totalSales)}
            </div>
            <span className="text-[10px] text-slate-500 mt-0.5 block">
              {consolidatedOverview.invoiceCount} {t('posted invoice(s)')}
            </span>
          </div>

          <div className="p-4 rounded-2xl liquid-glass-card liquid-card-reveal liquid-stagger-2 border min-w-0">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider block">
              {t('Total Cash Collected')}
            </span>
            <div className="text-xl font-black text-cyan-700 dark:text-cyan-300 font-mono tabular-nums mt-1 break-words ltr-keep">
              {erpStore.formatMoney(consolidatedOverview.cashCollected)}
            </div>
            <span className="text-[10px] text-slate-500 mt-0.5 block">{t('Cash receipts across branches')}</span>
          </div>

          <div className="p-4 rounded-2xl liquid-glass-card liquid-card-reveal liquid-stagger-3 border min-w-0">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider block">
              {t('Card / Bank / Other Payments')}
            </span>
            <div className="text-xl font-black text-indigo-600 dark:text-indigo-400 font-mono tabular-nums mt-1 break-words ltr-keep">
              {erpStore.formatMoney(consolidatedOverview.cardBankOther)}
            </div>
            <span className="text-[10px] text-slate-500 mt-0.5 block">{t('Non-cash settled receipts')}</span>
          </div>

          <div className="p-4 rounded-2xl liquid-glass-card liquid-card-reveal liquid-stagger-4 border border-amber-300/80 dark:border-amber-600/45 min-w-0">
            <span className="text-[10px] text-amber-700 dark:text-amber-300 uppercase font-bold tracking-wider block">
              {t('Pending Customer Collections')}
            </span>
            <div className="text-xl font-black text-amber-600 dark:text-amber-300 font-mono tabular-nums mt-1 break-words ltr-keep">
              {erpStore.formatMoney(consolidatedOverview.pendingCustomerCollections)}
            </div>
            <span className="text-[10px] text-slate-500 mt-0.5 block">{t('Outstanding customer credit dues')}</span>
          </div>
        </div>

        {/* 3. AVAILABLE BRANCHES DIRECTORY (SELECT A BRANCH TO OPEN) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Building2 className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              {t('Available Branches ({count}) — Select Branch to Open', { count: accessibleBranches.length })}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {accessibleBranches.map((br) => {
              const rowStat = branchSalesReport.find((r) => r.branchId === br.id);
              const staffCount = erpStore.employees.filter(
                (e) => e.status === 'active' && (e.branchId === br.id || e.authorizedBranchIds?.includes(br.id))
              ).length;
              return (
                <div
                  key={br.id}
                  className="p-5 rounded-2xl liquid-glass-card liquid-card-reveal border flex flex-col justify-between gap-4 hover:border-cyan-500/60"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded bg-cyan-50 dark:bg-cyan-950 border border-cyan-300 dark:border-cyan-700 text-cyan-700 dark:text-cyan-300 font-mono font-bold text-[10px] ltr-keep">
                            {br.branchCode}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400 ltr-keep">ID: {br.id}</span>
                        </div>
                        <h3 className="text-base font-black text-slate-900 dark:text-white mt-1 truncate">{br.name}</h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {br.address || t('Main Location')} {br.phone ? `· ${br.phone}` : ''}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                          br.isActive
                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {br.isActive ? t('Active') : t('Inactive')}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 pt-1">
                      <span>{t('Manager')}: <strong className="text-slate-800 dark:text-slate-200">{br.managerName || '—'}</strong></span>
                      <span className="flex items-center gap-1"><Users className="w-3 h-3" /> {staffCount} {t('Staff')}</span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                      <div>
                        <span className="text-[10px] text-slate-500 block">{t('Sales')}</span>
                        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums ltr-keep">
                          {erpStore.formatMoney(rowStat?.totalSales ?? 0)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">{t('Cash Col.')}</span>
                        <span className="font-mono font-bold text-cyan-700 dark:text-cyan-300 tabular-nums ltr-keep">
                          {erpStore.formatMoney(rowStat?.cashCollected ?? 0)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">{t('Pending Dues')}</span>
                        <span className="font-mono font-bold text-amber-600 dark:text-amber-300 tabular-nums ltr-keep">
                          {erpStore.formatMoney(rowStat?.pendingCustomerCollections ?? 0)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={!br.isActive || !onOpenBranch}
                      onClick={() => onOpenBranch?.(br.id)}
                      className="w-full py-2.5 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-45 text-white font-black text-xs flex items-center justify-center gap-2 shadow-sm liquid-glass-btn-press"
                    >
                      <span>{t('Open Branch Workspace')}</span>
                      <ArrowRight className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
                    </button>
                    {erpStore.getShopMoneyAccessPermissionsForUser(currentUser).view && onOpenShopMoneyExcess && (
                      <button
                        type="button"
                        disabled={!br.isActive}
                        onClick={() => onOpenShopMoneyExcess(br.id)}
                        className="w-full py-2 px-3 rounded-xl bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/60 disabled:opacity-45 border border-teal-300 dark:border-teal-700 text-teal-800 dark:text-teal-200 font-bold text-xs flex items-center justify-center gap-1.5 transition"
                      >
                        <Coins className="w-3.5 h-3.5" />
                        <span>{tr.nav.shop_money_access || t('Shop Money Excess')}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 4. BRANCH-WISE SALES & COLLECTION REPORT TABLE */}
        <div className="liquid-glass-surface rounded-2xl border overflow-hidden">
          <div className="p-4 border-b border-slate-200/75 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                {t('Branch-Wise Sales & Collection Report')}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t('Period')}: <span className="ltr-keep">{periodDisplayLabel}</span> · {t('Consolidated summary across selected branches')}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className={`w-full ${isRtl ? 'text-right' : 'text-left'} text-xs`}>
              <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3 py-2">{t('Branch Name & ID')}</th>
                  <th className="px-3 py-2 text-center whitespace-nowrap">{t('Invoices')}</th>
                  <th className="px-3 py-2 text-right whitespace-nowrap">{t('Total Sales')}</th>
                  <th className="px-3 py-2 text-right whitespace-nowrap">{t('Cash Collected')}</th>
                  <th className="px-3 py-2 text-right whitespace-nowrap">{t('Card / Bank / Other')}</th>
                  <th className="px-3 py-2 text-right whitespace-nowrap">{t('Pending Customer Collections')}</th>
                  <th className="px-3 py-2 text-center whitespace-nowrap">{t('Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {branchSalesReport.map((row) => (
                  <tr key={row.branchId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                    <td className="px-3 py-2">
                      <div className="font-bold text-slate-900 dark:text-white leading-snug">{row.branchName}</div>
                      <div className="text-[10px] font-mono text-slate-500 leading-tight ltr-keep">
                        {t('Code')}: {row.branchCode} · ID: {row.branchId}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-center font-mono font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {row.invoiceCount}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-black text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                      {erpStore.formatMoney(row.totalSales)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-cyan-700 dark:text-cyan-300 tabular-nums whitespace-nowrap">
                      {erpStore.formatMoney(row.cashCollected)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-indigo-600 dark:text-indigo-400 tabular-nums whitespace-nowrap">
                      {erpStore.formatMoney(row.cardBankOther)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-amber-600 dark:text-amber-300 tabular-nums whitespace-nowrap">
                      {erpStore.formatMoney(row.pendingCustomerCollections)}
                    </td>
                    <td className="px-3 py-2 text-center whitespace-nowrap">
                      <button
                        type="button"
                        disabled={!row.isActive || !onOpenBranch}
                        onClick={() => onOpenBranch?.(row.branchId)}
                        className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-45 text-white font-bold text-[11px] inline-flex items-center gap-1"
                      >
                        {t('Open')} <ArrowRight className={`w-3 h-3 ${isRtl ? 'rotate-180' : ''}`} />
                      </button>
                    </td>
                  </tr>
                ))}
                {branchSalesReport.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                      {t('No branches match the selected filter.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <UnifiedAddProductModal
          isOpen={showAddProductModal}
          onClose={() => setShowAddProductModal(false)}
          currentUser={currentUser}
          branchId={branchFilter !== 'ALL' ? branchFilter : erpStore.activeBranchId}
          mode="dashboard"
        />
      </div>
    );
  }

  return (
    <div
      ref={dashboardRootRef}
      onClickCapture={handleDashboardClickCapture}
      onKeyDown={handleDashboardKeyDown}
      className="space-y-4 min-w-0"
    >
      {/* 1. QUICK POS LAUNCH & CONSOLIDATED DATE FILTERS */}
      <div className="p-4 liquid-glass-surface liquid-card-reveal rounded-2xl border space-y-3 min-w-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {(() => {
            const activeBranchProfile = erpStore.activeBranchId === 'ALL' && !erpStore.openedBranchId
              ? null
              : erpStore.getActiveBranchProfile();
            const dashShopTitle = activeBranchProfile
              ? activeBranchProfile.shopName
              : erpStore.settings.shopNameEn && erpStore.settings.shopNameEn !== 'MY ERP'
              ? erpStore.settings.shopNameEn
              : 'MY ERP SHOP';
            return (
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-md bg-cyan-50 dark:bg-cyan-950 border border-cyan-300 dark:border-cyan-700/60 text-cyan-700 dark:text-cyan-300 text-[10px] font-mono font-bold uppercase">
                    {!activeBranchProfile
                      ? `${tr.allBranches} (${t('Consolidated')})`
                      : `${activeBranchProfile.branchName}${activeBranchProfile.branchCode ? ` (${activeBranchProfile.branchCode})` : ''}`}
                  </span>
                  {activeBranchProfile?.phone && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-mono font-semibold ltr-keep">
                      {activeBranchProfile.phone}
                    </span>
                  )}
                  {isSupervisor && (
                    <span className="px-2.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950 border border-amber-300 dark:border-amber-600/50 text-amber-700 dark:text-amber-300 text-[10px] font-bold uppercase">
                      {t('Supervisor Read-Only Mode')}
                    </span>
                  )}
                  <LiveClockBadge variant="dashboard" />
                </div>
                <h1 className="text-xl font-black text-slate-900 dark:text-white mt-1.5 tracking-tight break-words">
                  {dashShopTitle} — {!activeBranchProfile ? t('Consolidated Admin Dashboard') : t('Branch Executive Dashboard')}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeBranchProfile?.address ? <>{activeBranchProfile.address} • </> : null}
                  {t('Active Currency')}: <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 ltr-keep">{erpStore.settings.currency}</span> • {t('Period')}: <span className="font-mono font-bold text-slate-800 dark:text-slate-200 ltr-keep">{periodDisplayLabel}</span>
                </p>
              </div>
            );
          })()}

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onNavigate('sales_billing')}
              className="flex items-center gap-1.5 px-3 py-2 bg-cyan-600 hover:bg-cyan-500 text-white font-black text-xs rounded-xl shadow liquid-glass-btn-press"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{t('Invoice / POS')}</span>
            </button>
            {canAccessWarranty && (
              <button
                type="button"
                onClick={() => onNavigate('warranty_collection')}
                className="flex items-center gap-1.5 px-3 py-2 bg-purple-600 hover:bg-purple-500 text-white font-black text-xs rounded-xl shadow liquid-glass-btn-press"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{tr.nav.warranty_collection}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('stock_checking')}
              className="flex items-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs rounded-xl shadow liquid-glass-btn-press"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>{t('Stock Checking')}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('branch_transfers')}
              className="flex items-center gap-1.5 px-3 py-2 bg-sky-600 hover:bg-sky-500 text-white font-black text-xs rounded-xl shadow liquid-glass-btn-press"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>{t('Branch Transfers')}</span>
            </button>
            {!isSupervisor && (
              <button
                type="button"
                onClick={() => setShowAddProductModal(true)}
                className="flex items-center gap-1.5 px-3 py-2 liquid-glass-control border border-cyan-200/80 dark:border-slate-700 text-cyan-700 dark:text-cyan-300 font-bold text-xs rounded-xl liquid-glass-btn-press"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>{tr.addProduct}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('daily_cash')}
              className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50/85 dark:bg-emerald-950/65 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 border border-emerald-300/80 dark:border-emerald-600/45 text-emerald-700 dark:text-emerald-300 font-bold text-xs rounded-xl liquid-glass-btn-press"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>{t('Daily Cash')}</span>
            </button>
            {erpStore.getShopMoneyAccessPermissionsForUser(currentUser).view && (
              <button
                type="button"
                onClick={() => onNavigate('shop_money_access')}
                className="flex items-center gap-1.5 px-3 py-2 bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs rounded-xl shadow liquid-glass-btn-press"
              >
                <Coins className="w-3.5 h-3.5" />
                <span>{tr.nav.shop_money_access || t('Shop Money Access')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Date Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
          <span className="flex items-center gap-1 font-bold text-slate-600 dark:text-slate-400 mr-1">
            <Calendar className="w-3.5 h-3.5" /> {tr.filter}:
          </span>
          <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-1 py-0.5">
            <button
              type="button"
              onClick={() => stepDay(-1)}
              title={t('Previous Day')}
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
            >
              <ChevronLeft className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
            </button>
            <input
              type="date"
              value={dateFrom === dateTo ? dateFrom : selectedDay}
              onChange={(e) => pickSpecificDay(e.target.value)}
              className="bg-transparent text-slate-900 dark:text-slate-200 font-mono font-bold text-xs focus:outline-none ltr-keep"
            />
            <button
              type="button"
              onClick={() => stepDay(1)}
              title={t('Next Day')}
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
            >
              <ChevronRight className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
            </button>
          </div>
          {[
            { id: 'today', label: tr.today },
            { id: 'yesterday', label: tr.yesterday },
            { id: 'week', label: t('This Week') },
            { id: 'month', label: t('This Month') },
            { id: 'custom', label: t('Custom Range') },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                if (p.id === 'today') pickSpecificDay(todayStr);
                else if (p.id === 'yesterday') pickSpecificDay(yesterdayStr);
                else setDatePreset(p.id as any);
              }}
              className={`px-3 py-1 rounded-lg font-bold border transition ${
                datePreset === p.id
                  ? 'bg-cyan-600 text-white border-cyan-600'
                  : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
              }`}
            >
              {p.label}
            </button>
          ))}
          {datePreset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs"
              />
              <span>→</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs"
              />
            </div>
          )}
        </div>
      </div>

      {/* 2. MASTER SALES ON/OFF CONTROLS & OWNER PROFIT BLOCK */}
      <div className="p-4 liquid-glass-surface liquid-card-reveal liquid-stagger-1 rounded-2xl border flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Power className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
          <div>
            <span className="font-bold text-slate-900 dark:text-white text-xs block">{t('Department Sales ON/OFF Controls')}</span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {canToggleSales && !isSupervisor
                ? t('Admin master controls — toggle POS billing per department')
                : t('Live billing operational state (Admin controlled)')}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {/* Global Toggle */}
          <button
            type="button"
            onClick={() => handleToggleDepartment('global')}
            disabled={!canToggleSales || isSupervisor}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-bold transition ${
              erpStore.settings.globalSalesEnabled
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-600/50 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950/70 border-rose-300 dark:border-rose-600/50 text-rose-700 dark:text-rose-300'
            } disabled:opacity-75`}
          >
            <span>{t('Global POS')}:</span>
            <span className="font-mono font-black">{erpStore.settings.globalSalesEnabled ? t('ON') : t('OFF')}</span>
          </button>

          {/* Mobile Toggle */}
          <button
            type="button"
            onClick={() => handleToggleDepartment('mobile')}
            disabled={!canToggleSales || isSupervisor}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-bold transition ${
              erpStore.settings.mobileSalesEnabled
                ? 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-cyan-700 dark:text-cyan-300'
                : 'bg-rose-50 dark:bg-rose-950/70 border-rose-300 dark:border-rose-600/50 text-rose-700 dark:text-rose-300'
            } disabled:opacity-75`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>{t('Mobile')}: {erpStore.settings.mobileSalesEnabled ? t('ON') : t('OFF')}</span>
          </button>

          {/* Watch Toggle */}
          <button
            type="button"
            onClick={() => handleToggleDepartment('watch')}
            disabled={!canToggleSales || isSupervisor}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-bold transition ${
              erpStore.settings.watchSalesEnabled
                ? 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-amber-700 dark:text-amber-300'
                : 'bg-rose-50 dark:bg-rose-950/70 border-rose-300 dark:border-rose-600/50 text-rose-700 dark:text-rose-300'
            } disabled:opacity-75`}
          >
            <Watch className="w-3.5 h-3.5" />
            <span>{t('Watch')}: {erpStore.settings.watchSalesEnabled ? t('ON') : t('OFF')}</span>
          </button>

          {/* Service Toggle */}
          <button
            type="button"
            onClick={() => handleToggleDepartment('service')}
            disabled={!canToggleSales || isSupervisor}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-bold transition ${
              erpStore.settings.serviceSalesEnabled
                ? 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-rose-700 dark:text-rose-300'
                : 'bg-rose-50 dark:bg-rose-950/70 border-rose-300 dark:border-rose-600/50 text-rose-700 dark:text-rose-300'
            } disabled:opacity-75`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>{t('Service')}: {erpStore.settings.serviceSalesEnabled ? t('ON') : t('OFF')}</span>
          </button>

          {/* Global F11 Show/Hide Purchase Cost Switch (Cost Only) */}
          <CostVisibilityToggleButton compact />

          {/* Independent Admin Total Sale Profit ON/OFF Switch (Does not hide Item-Wise Profit or affect Cost) */}
          <TotalSaleProfitToggleButton compact />

          {/* Owner Profit Block Switch (Super Admin Only) */}
          {isSuper && !isSupervisor && (
            <button
              type="button"
              onClick={handleToggleProfitPrivacy}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-bold transition ${
                erpStore.settings.hideProfitFromStaff
                  ? 'bg-purple-50 dark:bg-purple-950/60 border-purple-300 dark:border-purple-500/50 text-purple-700 dark:text-purple-300'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {erpStore.settings.hideProfitFromStaff ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{t('Staff Profit Block')}: {erpStore.settings.hideProfitFromStaff ? t('LOCKED') : t('OPEN')}</span>
            </button>
          )}
        </div>
      </div>

      {/* 3. BRANCH CASH SUMMARY (Strict 1-8 Priority Hierarchy) */}
      <div className="p-4 sm:p-5 rounded-2xl liquid-glass-surface liquid-card-reveal liquid-stagger-2 border space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-sm font-black text-slate-900 dark:text-white tracking-tight">
              {t('Daily Branch Cash Summary')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('daily_cash')}
            className="px-3 py-1 rounded-lg bg-emerald-50/85 dark:bg-emerald-950/60 hover:bg-emerald-100 border border-emerald-300/80 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] liquid-glass-btn-press"
          >
            {t('Open Daily Cash Drawer')}
          </button>
        </div>

        {/* Row 1: Core Physical Cash & Drawer Summary (1-4) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* 1. Total Daily Cash in Hand (Prominent Primary Card) */}
          <div
            onClick={() => onNavigate('daily_cash')}
            className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50/90 via-teal-50/80 to-white/80 dark:from-emerald-950/70 dark:via-teal-950/55 dark:to-slate-900/75 border-2 border-emerald-500/70 dark:border-emerald-500/60 shadow-md cursor-pointer liquid-glass-subcard min-w-0"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-emerald-800 dark:text-emerald-300 uppercase font-black tracking-wider">
                1. {t('Total Daily Cash in Hand')}
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-black uppercase">
                {t('Drawer')}
              </span>
            </div>
            <div
              className={`text-2xl font-black font-mono tabular-nums mt-1.5 break-words ltr-keep ${
                liveDrawer.expectedClosingCash < 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {erpStore.formatMoney(liveDrawer.expectedClosingCash)}
            </div>
            <span className="text-[10px] text-emerald-700/85 dark:text-emerald-400/85 mt-1 block font-semibold ltr-keep">
              {liveDrawer.openingCash > 0
                ? `${t('Counter Cash')}: ${erpStore.formatMoney(liveDrawer.totalCashNet)} + ${t('Opening')}: ${erpStore.formatMoney(liveDrawer.openingCash)}`
                : t('Counter Cash (Gross Cash - Return - Purchase - Expense)')}
            </span>
          </div>

          {/* 2. Total Cash Sales */}
          <div className="p-4 rounded-2xl liquid-glass-subcard border min-w-0">
            <span className="text-[10px] text-slate-600 dark:text-slate-400 uppercase font-black tracking-wider block">
              2. {t('Total Cash Sales')}
            </span>
            <div className="text-xl font-black text-cyan-700 dark:text-cyan-300 font-mono tabular-nums mt-1.5 break-words ltr-keep">
              {erpStore.formatMoney(liveDrawer.cashSales)}
            </div>
            <span className="text-[10px] text-slate-500 mt-1 block">{t('Net today cash sales')}</span>
          </div>

          {/* 3. Total Cash Received */}
          <div className="p-4 rounded-2xl liquid-glass-subcard border min-w-0">
            <span className="text-[10px] text-slate-600 dark:text-slate-400 uppercase font-black tracking-wider block">
              3. {t('Total Cash Received')}
            </span>
            <div className="text-xl font-black text-slate-900 dark:text-white font-mono tabular-nums mt-1.5 break-words ltr-keep">
              {erpStore.formatMoney(liveDrawer.totalCashReceived)}
            </div>
            <span className="text-[10px] text-slate-500 mt-1 block">{t('Sales + Customer Dues + Cashbook In')}</span>
          </div>

          {/* 4. Total Daily Expenses */}
          <div
            onClick={() => onNavigate('expenses')}
            className="p-4 rounded-2xl liquid-glass-subcard border border-rose-200/85 dark:border-rose-900/55 hover:border-rose-400 cursor-pointer min-w-0"
          >
            <span className="text-[10px] text-rose-700 dark:text-rose-300 uppercase font-black tracking-wider block">
              4. {t('Total Daily Expenses')}
            </span>
            <div className="text-xl font-black text-rose-600 dark:text-rose-400 font-mono tabular-nums mt-1.5 break-words ltr-keep">
              {erpStore.formatMoney(liveDrawer.cashExpenses)}
            </div>
            <span className="text-[10px] text-slate-500 mt-1 block">{t('Daily drawer & shop cash out')}</span>
          </div>
        </div>

        {/* Row 2: Secondary Payment & Payout Breakdown (5-8) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          {/* 5. ATM Payments (Net After Charges) */}
          <div className="p-3.5 rounded-xl liquid-glass-subcard border border-indigo-200/80 dark:border-indigo-800/60 min-w-0">
            <span className="text-[10px] text-indigo-700 dark:text-indigo-300 uppercase font-bold tracking-wider block">
              5. {t('ATM Payments (Net)')}
            </span>
            <div className="text-base font-black text-indigo-700 dark:text-indigo-300 font-mono tabular-nums mt-1 ltr-keep">
              {`${erpStore.settings.currency || 'QAR'} ${Math.round(erpStore.convertFromBaseQar(liveDrawer.atmPayments)).toLocaleString('en-US')}`}
            </div>
            <span className="text-[9.5px] text-slate-500 dark:text-slate-400 block mt-0.5">
              {t('After ATM charges')}
            </span>
          </div>

          {/* 6. Card Sales */}
          <div className="p-3.5 rounded-xl liquid-glass-subcard border min-w-0">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider block">
              6. {t('Card Sales')}
            </span>
            <div className="text-base font-black text-blue-700 dark:text-blue-300 font-mono tabular-nums mt-1 ltr-keep">
              {erpStore.formatMoney(liveDrawer.cardSalesTotal)}
            </div>
          </div>

          {/* 7. Customer Change Payouts */}
          <div className="p-3.5 rounded-xl liquid-glass-subcard border min-w-0">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider block">
              7. {t('Customer Change Payouts')}
            </span>
            <div className="text-base font-black text-amber-700 dark:text-amber-300 font-mono tabular-nums mt-1 ltr-keep">
              {erpStore.formatMoney(liveDrawer.cashChangeReturned)}
            </div>
          </div>

          {/* 8. Other Payment Transactions */}
          <div className="p-3.5 rounded-xl liquid-glass-subcard border min-w-0">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider block">
              8. {t('Other Payment Transactions')}
            </span>
            <div className="text-base font-black text-slate-800 dark:text-slate-200 font-mono tabular-nums mt-1 ltr-keep">
              {erpStore.formatMoney(liveDrawer.otherPaymentTransactions)}
            </div>
          </div>
        </div>
      </div>

      {/* 4. CORE CONSOLIDATED FINANCIAL KPI GRID */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="p-4 rounded-2xl liquid-glass-card liquid-card-reveal liquid-stagger-1 border min-w-0">
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider block">{t('Total Sales (Period)')}</span>
          <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono tabular-nums mt-1 break-words ltr-keep">
            {erpStore.formatMoney(todaySales)}
          </div>
          <span className="text-[10px] text-slate-500 mt-0.5 block">
            {periodSalesCount} {t('posted invoices')}
          </span>
        </div>

        <div className="p-4 rounded-2xl liquid-glass-card liquid-card-reveal liquid-stagger-2 border min-w-0">
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider block">{t('Total Purchases (Period)')}</span>
          <div className="text-xl font-black text-cyan-700 dark:text-cyan-300 font-mono tabular-nums mt-1 break-words ltr-keep">
            {isCostRevealed ? erpStore.formatMoney(todayPurchases) : MASKED_COST_TEXT}
          </div>
          <span className="text-[10px] text-slate-500 mt-0.5 block">
            {periodPurchasesCount} {t('purchase bills')}
          </span>
        </div>

        {canSeeTotalSaleProfit ? (
          <div className="p-4 rounded-2xl liquid-glass-card liquid-card-reveal liquid-stagger-3 border border-emerald-300/80 dark:border-emerald-500/45 min-w-0">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-emerald-700 dark:text-emerald-300 uppercase font-bold tracking-wider block">{t('Total Sales Profit')}</span>
              <Shield className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            </div>
            <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono tabular-nums mt-1 break-words ltr-keep">
              {erpStore.formatMoney(netProfit)}
            </div>
            <span className="text-[10px] text-emerald-600/80 dark:text-emerald-500/80 block mt-0.5">{t('Owner Confidential')}</span>
          </div>
        ) : (
          <div className="p-4 rounded-2xl liquid-glass-card liquid-card-reveal liquid-stagger-3 border min-w-0">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider block">{t('Total Sales Profit')}</span>
              <Lock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-600 shrink-0" />
            </div>
            <div className="text-sm font-bold text-slate-500 mt-2">
              {!isTotalSaleProfitVisible ? t('Hidden (Total Sale Profit OFF)') : t('Hidden (Profit Block Active)')}
            </div>
          </div>
        )}

        <div className="p-4 rounded-2xl liquid-glass-card liquid-card-reveal liquid-stagger-4 border min-w-0">
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider block">{t('Period Expenses & Cashbook')}</span>
          <div className="text-xl font-black text-rose-600 dark:text-rose-400 font-mono tabular-nums mt-1 break-words ltr-keep">
            {erpStore.formatMoney(totalExpenses)}
          </div>
          <span className="text-[10px] text-slate-500 mt-0.5 block">{t('Net Cashbook')}: <span className="ltr-keep">{erpStore.formatMoney(cashBalance)}</span></span>
        </div>

        <div
          onClick={() => onNavigate('customer_dues')}
          className="p-4 rounded-2xl liquid-glass-card border hover:border-amber-400 dark:hover:border-amber-500/45 cursor-pointer min-w-0"
        >
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider block">{t('Total Customer Dues')}</span>
          <div className="text-xl font-black text-amber-600 dark:text-amber-300 font-mono tabular-nums mt-1 break-words ltr-keep">
            {erpStore.formatMoney(customerDues)}
          </div>
        </div>

        <div
          onClick={() => onNavigate('supplier_payments')}
          className="p-4 rounded-2xl liquid-glass-card border hover:border-rose-400 dark:hover:border-rose-500/45 cursor-pointer min-w-0"
        >
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider block">{t('Total Supplier Dues')}</span>
          <div className="text-xl font-black text-rose-600 dark:text-rose-300 font-mono tabular-nums mt-1 break-words ltr-keep">
            {erpStore.formatMoney(supplierDues)}
          </div>
        </div>

        <div
          onClick={() => onNavigate('inventory')}
          className="p-4 rounded-2xl liquid-glass-card border hover:border-cyan-400 dark:hover:border-cyan-500/45 cursor-pointer min-w-0"
        >
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider block">{t('Total Stock Value')}</span>
          <div className="text-xl font-black text-cyan-600 dark:text-cyan-400 font-mono tabular-nums mt-1 break-words ltr-keep">
            {erpStore.formatMoney(totalInventoryValue)}
          </div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5">
            {mobileInStock.length} {t('Mobiles')} · {watchStockCount} {t('Watches')} · {servicePartsCount} {t('Parts')} · {lowStockCount} {t('Low')}
          </span>
        </div>

        {canAccessWarranty && (
          <div
            onClick={() => onNavigate('warranty_collection')}
            className="p-4 rounded-2xl liquid-glass-card border border-purple-200/80 dark:border-purple-800/60 hover:border-purple-400 cursor-pointer min-w-0"
          >
            <span className="text-[10px] text-purple-700 dark:text-purple-300 uppercase font-bold tracking-wider block">{t('Total Warranty Pending')}</span>
            <div className="text-xl font-black text-purple-600 dark:text-purple-400 font-mono tabular-nums mt-1">
              {warrantyPendingCount} {t('Items')}
            </div>
            <span className="text-[10px] text-slate-500 mt-0.5 block">{t('Open Driver & Company transfers')}</span>
          </div>
        )}

        <div
          onClick={() => onNavigate('driver_collection')}
          className="p-4 rounded-2xl liquid-glass-card border border-amber-200/80 dark:border-amber-800/60 hover:border-amber-400 cursor-pointer min-w-0"
        >
          <span className="text-[10px] text-amber-700 dark:text-amber-300 uppercase font-bold tracking-wider block">{t('Total Driver Cash Pending')}</span>
          <div className="text-xl font-black text-amber-600 dark:text-amber-400 font-mono tabular-nums mt-1 ltr-keep">
            {erpStore.formatMoney(pendingDriverCash)}
          </div>
          <span className="text-[10px] text-slate-500 mt-0.5 block">{pendingDriverCount} {t('pending submission(s)')}</span>
        </div>

        <div
          onClick={() => onNavigate('driver_collection')}
          className="p-4 rounded-2xl liquid-glass-card border border-emerald-200/80 dark:border-emerald-800/60 hover:border-emerald-400 cursor-pointer min-w-0 sm:col-span-2"
        >
          <span className="text-[10px] text-emerald-700 dark:text-emerald-300 uppercase font-bold tracking-wider block">{t('Total Supervisor Cash Received (Period)')}</span>
          <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono tabular-nums mt-1 ltr-keep">
            {erpStore.formatMoney(supervisorCashReceived)}
          </div>
          <span className="text-[10px] text-slate-500 mt-0.5 block">{t('Physically verified & confirmed across authorized branches')}</span>
        </div>
      </div>

      {/* LIVE DAILY DEPARTMENT SALES BAR */}
      <div className="p-4 rounded-2xl liquid-glass-surface border grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
        <div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold block">{t('Mobile Daily Sales')}</span>
          <span className="font-mono font-black text-cyan-700 dark:text-cyan-300 text-sm tabular-nums ltr-keep">{erpStore.formatMoney(liveDrawer.mobileDailySales)}</span>
        </div>
        <div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold block">{t('Watch Daily Sales')}</span>
          <span className="font-mono font-black text-amber-600 dark:text-amber-300 text-sm tabular-nums ltr-keep">{erpStore.formatMoney(liveDrawer.watchDailySales)}</span>
        </div>
        <div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold block">{t('Service Daily Sales')}</span>
          <span className="font-mono font-black text-rose-600 dark:text-rose-300 text-sm tabular-nums ltr-keep">{erpStore.formatMoney(liveDrawer.serviceDailySales)}</span>
        </div>
        <div>
          <span className="text-[10px] text-indigo-600 dark:text-indigo-400 uppercase font-bold block">{t('Recharge Sales')}</span>
          <span className="font-mono font-black text-indigo-700 dark:text-indigo-300 text-sm tabular-nums ltr-keep">{erpStore.formatMoney(liveDrawer.rechargeDailySales)}</span>
        </div>
        <div>
          <span className="text-[10px] text-purple-600 dark:text-purple-400 uppercase font-bold block">{t('Recharge Profit')}</span>
          <span className="font-mono font-black text-purple-700 dark:text-purple-300 text-sm tabular-nums ltr-keep">{erpStore.formatMoney(liveDrawer.rechargeDailyProfit)}</span>
        </div>
      </div>

      {/* 4. TWO-MONTH COMPARISON & OPERATIONAL ALERTS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
        {/* Two-Month Sales Comparison */}
        <div className="lg:col-span-2 p-5 rounded-2xl liquid-glass-card border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              {twoMonth.trend === 'up' ? (
                <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <TrendingDown className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              )}
              <span className="font-bold text-slate-900 dark:text-white text-sm">{t('Two-Month Sales Comparison')}</span>
            </div>
            <p className="text-slate-500 dark:text-slate-400">
              {twoMonth.previousMonth}: <span className="font-mono font-bold text-slate-800 dark:text-slate-200 ltr-keep">{erpStore.formatMoney(twoMonth.previousTotal)}</span> {t('vs')} {twoMonth.currentMonth}: <span className="font-mono font-bold text-cyan-700 dark:text-cyan-300 ltr-keep">{erpStore.formatMoney(twoMonth.currentTotal)}</span>
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div
              className={`px-3 py-1.5 rounded-xl font-mono font-black border ltr-keep ${
                twoMonth.difference >= 0
                  ? 'bg-emerald-50/85 dark:bg-emerald-950/60 border-emerald-300/80 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-50/85 dark:bg-rose-950/60 border-rose-300/80 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
              }`}
            >
              {twoMonth.difference >= 0 ? '+' : ''}
              {twoMonth.percentChange.toFixed(1)}% ({twoMonth.trend.toUpperCase()})
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="px-3 py-1.5 liquid-glass-control text-slate-800 dark:text-slate-200 rounded-xl font-bold border liquid-glass-btn-press"
            >
              {t('Full Analytics')}
            </button>
          </div>
        </div>

        {/* Pending Driver / Cash Alerts */}
        <div className="p-5 rounded-2xl liquid-glass-card border flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500 dark:text-amber-400" />
              {t('Pending Shift & Driver Alerts')}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
            <span className="flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              {t('Expected Drawer Cash')}:
            </span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 ltr-keep">{erpStore.formatMoney(liveDrawer.expectedClosingCash)}</span>
          </div>
          <div className="flex items-center justify-between pt-1 border-t border-slate-200/75 dark:border-slate-700/60">
            <button
              type="button"
              onClick={() => onNavigate('daily_cash')}
              className="text-cyan-600 dark:text-cyan-400 hover:underline font-bold"
            >
              {pendingDailyClosingCount} {t('Open Drawer(s)')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('driver_collection')}
              className="text-amber-600 dark:text-amber-300 hover:underline font-bold flex items-center gap-1"
            >
              <Truck className="w-3.5 h-3.5" />
              {pendingDriverCount} {t('Pending Driver(s)')}
            </button>
          </div>
        </div>
      </div>

      {/* 5. THREE UNIFIED DIVIDED SECTIONS (Separated cleanly by <hr>, Sales ALWAYS before Purchase) */}
      <div className="p-4 sm:p-5 rounded-2xl liquid-glass-surface border space-y-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
            <h2 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider truncate">
              {t('Department Operations — Sales Always First')}
            </h2>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">{t('Mobile • Watch • Mobile Repairing')}</span>
        </div>

        {/* SECTION 1: MOBILE DEPARTMENT */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                <Smartphone className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-black text-slate-900 dark:text-white text-sm">1. {tr.mobileDepartment}</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t('Stock')}: {mobileInStock.length} {t('Mobiles (IMEI)')} • {t('Sales Volume')}: <span className="font-mono text-cyan-700 dark:text-cyan-300 font-bold ltr-keep">{erpStore.formatMoney(mobileSalesTotal)}</span>
                </p>
              </div>
            </div>
            <span className="text-[10px] font-mono px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-cyan-700 dark:text-cyan-300">
              {t('Valuation')}: <span className="ltr-keep">{erpStore.formatMoney(mobileValue)}</span>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('sales_billing')}
              className="py-2 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-black transition text-center"
            >
              1. {t('Sale')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('purchase_management')}
              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-center"
            >
              2. {t('Purchase')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('sales_returns')}
              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-center"
            >
              3. {t('Sales Return')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('purchase_returns')}
              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-center"
            >
              4. {t('Purchase Return')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('mobile_accessories')}
              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-center"
            >
              5. {t('Stock')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-center"
            >
              6. {tr.nav.reports}
            </button>
          </div>
        </div>

        <hr className="border-slate-200 dark:border-slate-800" />

        {/* SECTION 2: WATCH */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Watch className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-black text-slate-900 dark:text-white text-sm">2. {t('Watch Section')}</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t('Stock')}: {watchStockCount} {t('Watches')} • {t('Sales Volume')}: <span className="font-mono text-amber-600 dark:text-amber-300 font-bold ltr-keep">{erpStore.formatMoney(watchSalesTotal)}</span>
                </p>
              </div>
            </div>
            <span className="text-[10px] font-mono px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-amber-700 dark:text-amber-300">
              {t('Valuation')}: <span className="ltr-keep">{erpStore.formatMoney(watchValue)}</span>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('watch_sales')}
              className="py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black transition text-center"
            >
              1. {t('Sale')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('watch_purchase')}
              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-center"
            >
              2. {t('Purchase')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('sales_returns')}
              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-center"
            >
              3. {t('Sales Return')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('purchase_returns')}
              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-center"
            >
              4. {t('Purchase Return')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('watch_module')}
              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-center"
            >
              5. {t('Stock')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-center"
            >
              6. {tr.nav.reports}
            </button>
          </div>
        </div>

        <hr className="border-slate-200 dark:border-slate-800" />

        {/* SECTION 3: MOBILE SERVICE */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <Wrench className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-black text-slate-900 dark:text-white text-sm">3. {tr.serviceDepartment}</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t('Parts Stock')}: {servicePartsCount} {t('Spare Parts')} (<span className="ltr-keep">{erpStore.formatMoney(servicePartsValue)}</span>) • {t('Jobs')}: {periodServiceJobsCount} • {t('Service Revenue')}: <span className="font-mono text-rose-600 dark:text-rose-300 font-bold ltr-keep">{erpStore.formatMoney(serviceRevenueTotal)}</span>
                </p>
              </div>
            </div>
            <span className="text-[10px] font-mono px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-emerald-700 dark:text-emerald-300">
              {t('Pending Repairs')}: {scopedServiceJobs.filter((j) => !['Delivered', 'Cancelled'].includes(j.status)).length}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('mobile_repairing')}
              className="py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black transition text-center"
            >
              1. {t('Mobile Repairing')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('mobile_service')}
              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-center"
            >
              2. {t('Warranty Paper')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('sales_returns')}
              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-center"
            >
              3. {t('Sales Return')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('purchase_returns')}
              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-center"
            >
              4. {t('Purchase Return')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('warranty_management')}
              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-center"
            >
              5. {t('Warranty / Records')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-center"
            >
              6. {tr.nav.reports}
            </button>
          </div>
        </div>
      </div>

      <UnifiedAddProductModal
        isOpen={showAddProductModal}
        onClose={() => setShowAddProductModal(false)}
        currentUser={currentUser}
        branchId={erpStore.openedBranchId || erpStore.activeBranchId}
        mode="dashboard"
      />
    </div>
  );
};
