import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import {
  LayoutDashboard,
  ShoppingBag,
  Smartphone,
  Watch,
  Wrench,
  FileText,
  FileSpreadsheet,
  ShoppingCart,
  RotateCcw,
  Package,
  Users,
  Building2,
  HandCoins,
  ReceiptText,
  Truck,
  BookOpen,
  Wallet,
  CreditCard,
  UserCheck,
  Banknote,
  GitBranch,
  TrendingUp,
  History,
  Shield,
  Settings,
  FileSearch,
  DatabaseBackup,
  User,
  Lock,
  Menu,
  X,
  AlertTriangle,
  Sun,
  Moon,
  LogOut,
  Eye,
  EyeOff,
  Cloud,
  CloudOff,
  ArrowLeft,
  ShieldCheck,
  Languages,
  ClipboardCheck,
  ArrowLeftRight,
  Folder,
  Loader2,
  CheckCircle2,
  DatabaseBackup as BackupIcon,
  Radio,
  Coins,
} from 'lucide-react';
import { erpStore } from './services/erpStore';
import { CurrencyCode, EmployeeUser, Language, ModuleId, SettingsSectionId, ThemeMode } from './types/erp';
import { UI_LANGUAGES_ORDERED } from './i18n/translations';
import { UI_LANGUAGE_STORAGE_KEY, useLanguage } from './i18n/LanguageContext';
import { CostVisibilityProvider } from './contexts/CostVisibilityContext';
import { CancelGuardProvider } from './contexts/CancelGuardContext';
import { CancelConfirmDialog } from './components/CancelConfirmDialog';
import { SoftwareBrandLogo, OFFICIAL_SOFTWARE_NAME } from './components/SoftwareBrandLogo';
import { clearAllViewStates } from './utils/viewStateRegistry';
import { CostVisibilityToggleButton, TotalSaleProfitToggleButton } from './components/CostVisibilityControls';
import {
  isAdminRole,
  isReadOnlySupervisor,
  isSuperAdmin,
  loadAuthSession,
  refreshAuthSession,
  saveAuthSession,
  updateAuthSessionBranch,
  clearAuthSession,
  DEFAULT_USER_PREFERENCES,
} from './services/security';
import { getQatarNowIso, getQatarTodayYmd } from './utils/qatarDate';
import { attachGlobalRowKeyboardNavigation } from './utils/keyboardNav';
import { emitSaveStatus, clearSaveStatus } from './services/notifySave';
import {
  LocalBackupFolderStatus,
  buildBackupFileName,
  getSavedLocalBackupFolder,
  hasRunDailySilentBackupToday,
  runDailySilentLocalBackup,
  selectLocalBackupFolder,
  triggerLocalFileDownload,
  writeBackupToLocalFolder,
} from './services/localFolderBackup';
import {
  isPopupBlockedError,
  redirectResultReady,
  getLastRedirectAuthNotice,
  clearLastRedirectAuthNotice,
} from './firebase';
import {
  NavStackEntry,
  createRootNavEntry,
  peekPreviousNavStep,
  popNavStep,
  pushNavStep,
} from './utils/navigationStack';

// Enterprise Components
import { LoginScreen } from './components/LoginScreen';
import { DashboardView } from './components/DashboardView';
import { SalesBillingView } from './components/SalesBillingView';
import { PurchaseManagementView } from './components/PurchaseManagementView';
import { ReturnsView } from './components/ReturnsView';
import { RepairServiceView } from './components/RepairServiceView';
import { MobileRepairingView } from './components/MobileRepairingView';
import { InventoryView } from './components/InventoryView';
import { BarcodeManagerView } from './components/BarcodeManagerView';
import { PartiesView } from './components/PartiesView';
import { PaymentVoucherView } from './components/PaymentVoucherView';
import { StatementOfAccountView } from './components/StatementOfAccountView';
import { DriverCollectionView } from './components/DriverCollectionView';
import { FinancialsView } from './components/FinancialsView';
import { DailyCashManagementView } from './components/DailyCashManagementView';
import { EmployeeManagementView } from './components/EmployeeManagementView';
import { StaffHrView } from './components/StaffHrView';
import { BranchManagementView } from './components/BranchManagementView';
import { ReportsView } from './components/ReportsView';
import { StockHistoryView } from './components/StockHistoryView';
import { SettingsView } from './components/SettingsView';
import { AuditLogsView } from './components/AuditLogsView';
import { AboutMeView } from './components/AboutMeView';
import { StockAdjustmentsView } from './components/StockAdjustmentsView';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { NotificationBell } from './components/NotificationBell';
import { ToastContainer } from './components/ToastContainer';
import { SaveStatusBar } from './components/SaveStatusBar';
import { DesktopUpdateBanner } from './components/DesktopUpdateBanner';
import { DriverPortalView } from './components/DriverPortalView';
import { WarrantyCollectionView } from './components/WarrantyCollectionView';
import { NoStockServiceView } from './components/NoStockServiceView';
import { StockCheckingView } from './components/StockCheckingView';
import { BranchTransferView } from './components/BranchTransferView';
import { CloudLoadDiagnosticBanner } from './components/CloudLoadDiagnosticBanner';
import { RechargeManagementView } from './components/RechargeManagementView';
import { ShopMoneyAccessView } from './components/ShopMoneyAccessView';

interface MenuEntry {
  id: ModuleId;
  label: string;
  icon: React.FC<{ className?: string }>;
  highlight?: boolean;
  alwaysOn?: boolean;
  adminOnly?: boolean;
}

const FULLSCREEN_MODULES: ModuleId[] = [
  'sales_billing',
  'invoice',
  'mobile_sales',
  'watch_sales',
  'mobile_accessories',
  'watch_module',
  'purchase_management',
  'mobile_purchase',
  'watch_purchase',
  'supplier_payments',
  'party_statement',
  'recharge_management',
  'inventory',
  'mobile_phones',
  'watches',
];

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [pendingSession, setPendingSession] = useState(() => loadAuthSession());
  const [currentUser, setCurrentUser] = useState<EmployeeUser | null>(() => {
    const sess = loadAuthSession();
    if (!sess) return null;
    const found = erpStore.employees.find((e) => e.id === sess.userId && e.status === 'active' && !e.isDeleted);
    if (found) {
      if (isAdminRole(found.role)) {
        const savedBr = sess.branchId || 'ALL';
        if (savedBr === 'ALL') {
          erpStore.activeBranchId = 'ALL';
          erpStore.openedBranchId = null;
        } else {
          const canon = erpStore.resolveCanonicalBranchId(savedBr);
          erpStore.activeBranchId = canon;
          erpStore.openedBranchId = canon;
        }
      } else {
        const lockedBr = erpStore.getLockedBranchIdForUser(found, sess.branchId) || erpStore.getDefaultBranchId();
        erpStore.activeBranchId = lockedBr;
        erpStore.openedBranchId = null;
      }
      return found;
    }
    return null;
  });
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const [guestThemeMode, setGuestThemeMode] = useState<ThemeMode>(() => {
    try {
      const saved = (localStorage.getItem('my_shop_erp_theme_mode') ||
        localStorage.getItem('my_shop_erp_guest_theme')) as ThemeMode | null;
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    } catch {}
    return erpStore.settings.defaultThemeMode || 'dark';
  });
  const [isGlobalScannerOpen, setIsGlobalScannerOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [accessBanner, setAccessBanner] = useState<string | null>(null);
  const [forcedLogoutNotice, setForcedLogoutNotice] = useState<string | null>(null);
  const [sessionRestoreStalled, setSessionRestoreStalled] = useState(false);
  const [cloudConnecting, setCloudConnecting] = useState(false);
  const [settingsInitialSection, setSettingsInitialSection] = useState<SettingsSectionId | undefined>(undefined);
  const [isWorkspaceDirty, setIsWorkspaceDirty] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutStageMessage, setLogoutStageMessage] = useState<string>('');
  const [logoutNotice, setLogoutNotice] = useState<string | null>(null);
  const [localBackupState, setLocalBackupState] = useState<'idle' | 'saving' | 'done' | 'error'>('idle');
  const [cloudBackupState, setCloudBackupState] = useState<'idle' | 'saving' | 'done' | 'queued' | 'error'>('idle');
  const [logoutFallbackReady, setLogoutFallbackReady] = useState(false);
  const logoutInProgressRef = useRef(false);
  const exitingIntentionallyRef = useRef(false);
  const sessionBranchRestoredForUserRef = useRef<string | null>(null);
  const navStackRef = useRef<NavStackEntry[]>([createRootNavEntry()]);
  const subViewStepBackRef = useRef<(() => boolean) | null>(null);
  const stepBackHandlerRef = useRef<(options?: { fromPopState?: boolean; confirmedClose?: boolean }) => void>(() => {});
  const sidebarAsideRef = useRef<HTMLElement | null>(null);
  const sidebarNavRef = useRef<HTMLDivElement | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const savedSidebarScrollTopRef = useRef<number>(0);
  const savedMobileSidebarScrollTopRef = useRef<number>(0);
  const lastClickedSidebarModuleRef = useRef<ModuleId | null>(null);
  const pendingSidebarFocusRestoreRef = useRef<boolean>(false);
  const moduleScrollPositionsRef = useRef<Record<string, number>>({});
  const pendingMainScrollRestoreRef = useRef<number | null>(null);
  const [branchExitConfirm, setBranchExitConfirm] = useState<{
    targetAction: 'dashboard' | 'switch_branch';
    targetBranchId?: string;
  } | null>(null);
  const [pendingNavConfirm, setPendingNavConfirm] = useState<{
    moduleId?: ModuleId;
    recordId?: string;
    settingsSection?: SettingsSectionId;
    isStepBack?: boolean;
  } | null>(null);
  const [pendingInventoryAction, setPendingInventoryAction] = useState<
    { mode: 'add_repairing' } | { mode: 'edit_repairing'; itemId: string } | null
  >(null);
  const [, setTick] = useState(0);

  const applyDocumentTheme = (mode: ThemeMode) => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const prefersDark = Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.dataset.theme = isDark ? 'dark' : 'light';
    root.style.colorScheme = isDark ? 'dark' : 'light';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0b1220' : '#f8fafc');
    }
  };

  const persistLocalThemeMode = (next: ThemeMode) => {
    try {
      localStorage.setItem('my_shop_erp_theme_mode', next);
      localStorage.setItem('my_shop_erp_guest_theme', next);
    } catch {}
  };

  const handleSetGuestTheme = (next: ThemeMode) => {
    setGuestThemeMode(next);
    persistLocalThemeMode(next);
    applyDocumentTheme(next);
  };

  // Dynamic viewport size detection for responsive LCD/Desktop POS lock
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      setViewportSize({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Auto-close mobile drawer when transitioning to desktop viewport
  useEffect(() => {
    if (viewportSize.width >= 1024 && sidebarOpen) {
      setSidebarOpen(false);
    }
  }, [viewportSize.width, sidebarOpen]);

  // Lock background page scroll cleanly when mobile sidebar drawer is open
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const shouldLock =
      Boolean(currentUser) &&
      currentUser?.role !== 'driver' &&
      !FULLSCREEN_MODULES.includes(activeModule) &&
      sidebarOpen &&
      viewportSize.width < 1024;

    if (!shouldLock) return;

    const scrollY = window.scrollY || window.pageYOffset || 0;
    const htmlEl = document.documentElement;
    const bodyEl = document.body;

    const prevHtmlOverflow = htmlEl.style.overflow;
    const prevBodyOverflow = bodyEl.style.overflow;
    const prevBodyPosition = bodyEl.style.position;
    const prevBodyTop = bodyEl.style.top;
    const prevBodyLeft = bodyEl.style.left;
    const prevBodyRight = bodyEl.style.right;
    const prevBodyWidth = bodyEl.style.width;

    htmlEl.style.overflow = 'hidden';
    bodyEl.style.overflow = 'hidden';
    bodyEl.style.position = 'fixed';
    bodyEl.style.top = `-${scrollY}px`;
    bodyEl.style.left = '0';
    bodyEl.style.right = '0';
    bodyEl.style.width = '100%';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      htmlEl.style.overflow = prevHtmlOverflow;
      bodyEl.style.overflow = prevBodyOverflow;
      bodyEl.style.position = prevBodyPosition;
      bodyEl.style.top = prevBodyTop;
      bodyEl.style.left = prevBodyLeft;
      bodyEl.style.right = prevBodyRight;
      bodyEl.style.width = prevBodyWidth;
      window.scrollTo(0, scrollY);
    };
  }, [currentUser, activeModule, sidebarOpen, viewportSize.width]);

  // Initialize Firestore listeners & real-time store subscription + hydration-safe session recovery
  useEffect(() => {
    const initialSess = loadAuthSession();
    // If no saved session exists (Login screen), bind lightweight pre_auth master listeners immediately.
    // If a saved session exists, wait for fast local IndexedDB hydration so setSessionScope() binds directly
    // into the authenticated scope in ONE pass instead of binding pre_auth then tearing down and re-binding!
    if (!initialSess) {
      erpStore.initFirestoreSync();
    }
    const resolvePendingSession = () => {
      const sess = loadAuthSession();
      if (!sess) {
        setPendingSession(null);
        return;
      }
      if (!erpStore.offlineHydrated && !erpStore.initialized) return;
      const rawRecord = erpStore.employees.find((e) => e.id === sess.userId);
      // Fresh-browser fallback: if local IndexedDB had no employee record for this saved session yet,
      // initiate pre_auth cloud master sync now so the user record can hydrate from Firestore.
      if (!rawRecord && !erpStore.initialized) {
        erpStore.initFirestoreSync();
        return;
      }
      const found = rawRecord && rawRecord.status === 'active' && !rawRecord.isDeleted ? rawRecord : undefined;
      const versionMismatch =
        found &&
        typeof sess.sessionVersion === 'number' &&
        typeof found.sessionVersion === 'number' &&
        found.sessionVersion > sess.sessionVersion;
      const assignedBranchDeactivated =
        found &&
        !isAdminRole(found.role) &&
        (() => {
          const lockedBr = erpStore.getLockedBranchIdForUser(found, sess.branchId);
          return Boolean(lockedBr && !erpStore.isBranchOperational(lockedBr));
        })();

      if (found && !versionMismatch && !assignedBranchDeactivated) {
        // Restore persisted branch selection accurately on initial page load / refresh ONLY,
        // without overwriting live branch switches on subsequent store.notify() emissions!
        if (sessionBranchRestoredForUserRef.current !== found.id) {
          if (isAdminRole(found.role)) {
            const savedBr = sess.branchId || 'ALL';
            if (savedBr === 'ALL') {
              erpStore.activeBranchId = 'ALL';
              erpStore.openedBranchId = null;
            } else {
              const canon = erpStore.resolveCanonicalBranchId(savedBr);
              const existsActive = erpStore.branches.some((b) => b.id === canon && !b.isDeleted);
              if (existsActive) {
                erpStore.activeBranchId = canon;
                erpStore.openedBranchId = canon;
              } else if (erpStore.initialized) {
                erpStore.activeBranchId = 'ALL';
                erpStore.openedBranchId = null;
                updateAuthSessionBranch('ALL');
              } else {
                erpStore.activeBranchId = canon;
                erpStore.openedBranchId = canon;
              }
            }
          } else {
            const lockedBr = erpStore.getLockedBranchIdForUser(found, sess.branchId) || erpStore.getDefaultBranchId();
            erpStore.activeBranchId = lockedBr;
            erpStore.openedBranchId = null;
            updateAuthSessionBranch(lockedBr);
          }
          if (erpStore.initialized || erpStore.offlineHydrated) {
            sessionBranchRestoredForUserRef.current = found.id;
          }
        } else if (!isAdminRole(found.role)) {
          // Continuously enforce non-admin lock even if live user profile branch changes
          const lockedBr = erpStore.getLockedBranchIdForUser(found) || erpStore.getDefaultBranchId();
          if (erpStore.activeBranchId !== lockedBr || erpStore.openedBranchId !== null) {
            erpStore.activeBranchId = lockedBr;
            erpStore.openedBranchId = null;
            updateAuthSessionBranch(lockedBr);
          }
        }
        refreshAuthSession();
        setCurrentUser((prev) => {
          if (!prev || prev.id !== found.id) return { ...found };
          const prevAuth = (prev.authorizedBranchIds || []).join(',');
          const nextAuth = (found.authorizedBranchIds || []).join(',');
          const prevTheme = prev.preferences?.themeMode;
          const nextTheme = found.preferences?.themeMode;
          if (
            prev.role !== found.role ||
            prev.branchId !== found.branchId ||
            prevAuth !== nextAuth ||
            prev.status !== found.status ||
            (nextTheme && prevTheme !== nextTheme)
          ) {
            return { ...found, preferences: found.preferences ? { ...found.preferences } : prev.preferences };
          }
          return prev;
        });
        setPendingSession(null);
      } else if (erpStore.initialized || rawRecord) {
        sessionBranchRestoredForUserRef.current = null;
        clearAuthSession();
        void erpStore.clearActiveFirestoreSession();
        setCurrentUser(null);
        setPendingSession(null);
        if (assignedBranchDeactivated) {
          setForcedLogoutNotice('Your session was ended because your assigned branch was deactivated or archived by Admin.');
        } else if (rawRecord && (rawRecord.isDeleted || rawRecord.status !== 'active')) {
          setForcedLogoutNotice('Your session was terminated because your employee account was deactivated or archived.');
        } else if (versionMismatch) {
          setForcedLogoutNotice('Your session was invalidated because your credentials or status were updated by Admin. Please sign in again.');
        }
      }
    };

    resolvePendingSession();
    const unsubscribe = erpStore.subscribe(() => {
      resolvePendingSession();
      setTick((t) => t + 1);
    });
    return unsubscribe;
  }, []);

  // Keep erpStore sessionScope synchronized with active authenticated user & strict branch lock
  // Note: For Admin users, Firestore query scope is always 'all' (UI branch switching must NEVER detach/re-read listeners).
  const currentUserAuthKey = currentUser
    ? [currentUser.branchId || '', ...(currentUser.authorizedBranchIds || [])].join(',')
    : '';
  const nonAdminScopeBranchKey =
    currentUser && !isAdminRole(currentUser.role) ? erpStore.activeBranchId : 'ADMIN_ALL';

  useEffect(() => {
    if (!currentUser) {
      erpStore.setSessionScope(undefined, undefined, undefined, false, undefined, undefined);
      return;
    }
    if (isAdminRole(currentUser.role)) {
      erpStore.setSessionScope(currentUser.role, 'ALL', undefined, true, currentUser.id, currentUser);
    } else {
      const lockedBr = erpStore.getLockedBranchIdForUser(currentUser) || erpStore.getDefaultBranchId();
      erpStore.setSessionScope(currentUser.role, lockedBr, [lockedBr], false, currentUser.id, currentUser);
    }
  }, [currentUser?.id, currentUser?.role, currentUserAuthKey, nonAdminScopeBranchKey]);

  // Lazy-bind heavy secondary collections (audit logs, backups, stock checks, HR, driver) only when opened
  useEffect(() => {
    if (!currentUser) return;
    erpStore.ensureModuleCollectionsBound(activeModule);
  }, [currentUser?.id, activeModule, erpStore.initialized]);

  // URL manipulation guard: strip any ?branch / ?branchId / #branch params for non-admin users
  useEffect(() => {
    if (typeof window === 'undefined' || !currentUser || isAdminRole(currentUser.role)) return;
    const sanitizeBranchParamsFromUrl = () => {
      try {
        const url = new URL(window.location.href);
        let mutated = false;
        ['branch', 'branchId', 'branch_id', 'activeBranch', 'activeBranchId'].forEach((param) => {
          if (url.searchParams.has(param)) {
            url.searchParams.delete(param);
            mutated = true;
          }
        });
        if (/branch/i.test(url.hash || '')) {
          url.hash = '';
          mutated = true;
        }
        if (mutated) {
          window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        }
      } catch {
        // Ignore non-standard URL schemes
      }
      const lockedBr = erpStore.getLockedBranchIdForUser(currentUser) || erpStore.getDefaultBranchId();
      if (erpStore.activeBranchId !== lockedBr || erpStore.openedBranchId !== null) {
        erpStore.activeBranchId = lockedBr;
        erpStore.openedBranchId = null;
        updateAuthSessionBranch(lockedBr);
      }
    };
    sanitizeBranchParamsFromUrl();
    window.addEventListener('popstate', sanitizeBranchParamsFromUrl);
    window.addEventListener('hashchange', sanitizeBranchParamsFromUrl);
    return () => {
      window.removeEventListener('popstate', sanitizeBranchParamsFromUrl);
      window.removeEventListener('hashchange', sanitizeBranchParamsFromUrl);
    };
  }, [currentUser?.id, currentUser?.role, currentUser?.branchId]);

  // Global PC Keyboard Navigation (ArrowUp / ArrowDown across rows & lists, logical Tab flow)
  useEffect(() => {
    return attachGlobalRowKeyboardNavigation();
  }, []);

  // Surface any post-redirect OAuth diagnostics to Admin once auth redirect resolves
  useEffect(() => {
    if (!currentUser || !isAdminRole(currentUser.role) || isReadOnlySupervisor(currentUser.role)) return;
    let active = true;
    void redirectResultReady.then(() => {
      if (!active) return;
      const notice = getLastRedirectAuthNotice();
      if (notice && !isPopupBlockedError(notice)) {
        setAccessBanner(notice);
        clearLastRedirectAuthNotice();
      }
    });
    return () => {
      active = false;
    };
  }, [currentUser]);

  // Restore Chrome tab/window close confirmation & auto-preserve local folder backup + offline queue
  useEffect(() => {
    const hasPendingSync = () =>
      isWorkspaceDirty ||
      erpStore.pendingQueue.length > 0 ||
      erpStore.getPendingSyncCount() > 0 ||
      erpStore.backupInProgress;

    const triggerBestEffortSilentLocalBackup = () => {
      if (!currentUser) return;
      try {
        const snapshotJson = erpStore.exportFullDatabase();
        void writeBackupToLocalFolder(snapshotJson, {
          allowDownloadFallback: false,
          requestPermissionIfNeeded: false,
        }).catch(() => {});
      } catch {}
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (exitingIntentionallyRef.current) return;
      try {
        erpStore.flushAuditLogBatch().catch(() => {});
        erpStore.flushOfflineSnapshotNow('exit').catch(() => {});
        if (erpStore.isOnline && erpStore.getPendingSyncCount() > 0) {
          erpStore.flushOfflineQueue().catch(() => {});
        }
        triggerBestEffortSilentLocalBackup();
      } catch {}
      if (currentUser || hasPendingSync()) {
        const msg = hasPendingSync()
          ? 'MY ERP SHOP is still syncing. Are you sure you want to close this window?'
          : 'Are you sure you want to close MY ERP SHOP? Use Exit & Backup to save a backup before closing.';
        e.preventDefault();
        e.returnValue = msg;
        return msg;
      }
    };

    const handleVisibilityOrPageHide = (evt: Event) => {
      if (evt.type === 'pagehide' || document.visibilityState === 'hidden') {
        try {
          erpStore.flushAuditLogBatch().catch(() => {});
          erpStore.flushOfflineSnapshotNow('exit').catch(() => {});
          if (erpStore.isOnline && erpStore.getPendingSyncCount() > 0) {
            erpStore.flushOfflineQueue().catch(() => {});
          }
          if (evt.type === 'pagehide') {
            triggerBestEffortSilentLocalBackup();
          }
        } catch {}
      }
    };

    const handleOnlineResume = () => {
      erpStore.flushOfflineQueue().catch(() => {});
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityOrPageHide);
    window.addEventListener('pagehide', handleVisibilityOrPageHide);
    window.addEventListener('online', handleOnlineResume);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityOrPageHide);
      window.removeEventListener('pagehide', handleVisibilityOrPageHide);
      window.removeEventListener('online', handleOnlineResume);
    };
  }, [currentUser, isWorkspaceDirty]);

  // Background daily silent local backup when the user is active (writes to saved folder or download fallback)
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    let inFlight = false;
    const mountedAt = Date.now();
    let lastActivityAt = Date.now();
    let lastAttemptAt = 0;

    const maybeRunDailyBackup = async (fromActivity: boolean) => {
      if (cancelled || inFlight) return;
      if (hasRunDailySilentBackupToday()) return;
      if (document.visibilityState !== 'visible') return;
      if (!erpStore.initialized && !erpStore.offlineHydrated) return;
      // Never write an automated local backup while a fresh device is still empty/errored or in local recovery mode
      if (erpStore.cloudLoadDiagnostic || erpStore.localRecoveryMode) return;
      if (erpStore.isFreshDeviceEmptyCache && !erpStore.initialized) return;

      const now = Date.now();
      // Brief startup grace period (12s) so initial hydration completes cleanly
      if (now - mountedAt < 12_000) return;
      // Only run when the user is actively using the app (within last 10 minutes)
      if (!fromActivity && now - lastActivityAt > 10 * 60_000) return;
      // Throttle attempts to at most once every 30s
      if (now - lastAttemptAt < 30_000) return;

      lastAttemptAt = now;
      inFlight = true;
      try {
        const snapshotJson = erpStore.exportFullDatabase();
        const res = await runDailySilentLocalBackup(snapshotJson);
        if (!cancelled && res.ok) {
          erpStore.addAuditLog(
            'DAILY_AUTO_LOCAL_BACKUP',
            'settings',
            'backup',
            `Daily silent backup saved (${res.mode === 'folder' ? `folder: ${res.folderName}` : 'download fallback'} — ${res.fileName})`,
            currentUser.name,
            currentUser.role
          );
        }
      } catch {
        // Silent background task — never interrupt operator workflow
      } finally {
        inFlight = false;
      }
    };

    const handleUserActivity = () => {
      lastActivityAt = Date.now();
      if (!hasRunDailySilentBackupToday() && Date.now() - mountedAt >= 12_000) {
        void maybeRunDailyBackup(true);
      }
    };

    const activityEvents: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'click', 'touchstart'];
    activityEvents.forEach((evt) => window.addEventListener(evt, handleUserActivity, { passive: true }));

    // Initial check after startup grace + periodic 60s check for long-running sessions / midnight rollover
    const startupTimer = window.setTimeout(() => {
      void maybeRunDailyBackup(false);
    }, 15_000);
    const intervalTimer = window.setInterval(() => {
      void maybeRunDailyBackup(false);
    }, 60_000);

    return () => {
      cancelled = true;
      window.clearTimeout(startupTimer);
      window.clearInterval(intervalTimer);
      activityEvents.forEach((evt) => window.removeEventListener(evt, handleUserActivity));
    };
  }, [currentUser]);

  // Step-by-step browser Back (popstate) & global Escape navigation handler
  useEffect(() => {
    if (!currentUser || currentUser.role === 'driver') return;
    if (typeof window === 'undefined') return;

    // Seed initial history guard entry so browser Back steps inside the ERP stack instead of jumping away
    if (!window.history.state?.erpNav) {
      window.history.replaceState(
        {
          erpNav: true,
          depth: Math.max(0, navStackRef.current.length - 1),
          module: activeModule,
          branchWorkspace: erpStore.openedBranchId || undefined,
        },
        ''
      );
      window.history.pushState(
        {
          erpNav: true,
          depth: Math.max(0, navStackRef.current.length - 1),
          module: activeModule,
          branchWorkspace: erpStore.openedBranchId || undefined,
        },
        ''
      );
    }

    const handlePopState = () => {
      stepBackHandlerRef.current({ fromPopState: true });
    };

    const handleGlobalEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Let CancelConfirmDialog handle Escape -> No cleanly
      if (document.querySelector('[data-erp-cancel-confirm-dialog="true"]')) return;

      // 1. Close top-level App modals/drawers one step at a time
      if (pendingNavConfirm) {
        e.preventDefault();
        setPendingNavConfirm(null);
        return;
      }
      if (branchExitConfirm) {
        e.preventDefault();
        setBranchExitConfirm(null);
        return;
      }
      if (logoutModalOpen) {
        if (!logoutBusy) {
          e.preventDefault();
          setLogoutModalOpen(false);
          setLogoutNotice(null);
          setLogoutFallbackReady(false);
        }
        return;
      }
      if (isGlobalScannerOpen) {
        e.preventDefault();
        setIsGlobalScannerOpen(false);
        return;
      }
      if (sidebarOpen) {
        e.preventDefault();
        setSidebarOpen(false);
        return;
      }

      // 2. Step back inside active sub-view modals / tabs (e.g., Stock Master modal or Settings sub-section)
      if (subViewStepBackRef.current && subViewStepBackRef.current()) {
        e.preventDefault();
        return;
      }

      // 3. Do not hijack Escape while user is actively typing inside an input/textarea/select
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName?.toLowerCase();
      const isEditingField =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(activeEl?.isContentEditable);
      if (isEditingField) return;

      // 4. Never navigate out of Daily Cash Management, Payment Voucher, or Recharge Management on Escape,
      //    and let dirty Sales/Purchase invoice screens handle their own single Escape cancel dialog (prevents double popup)
      if (
        activeModule === 'daily_cash' ||
        activeModule === 'supplier_payments' ||
        activeModule === 'recharge_management' ||
        document.querySelector('[data-erp-invoice-auth-dialog="true"]')
      ) {
        return;
      }
      const isDirtyBillingCancelOwner =
        isWorkspaceDirty &&
        (activeModule === 'sales_billing' ||
          activeModule === 'invoice' ||
          activeModule === 'mobile_sales' ||
          activeModule === 'watch_sales' ||
          activeModule === 'mobile_accessories' ||
          activeModule === 'watch_module' ||
          activeModule === 'purchase_management' ||
          activeModule === 'mobile_purchase' ||
          activeModule === 'watch_purchase');
      if (isDirtyBillingCancelOwner) return;

      // 5. Pop one step on the internal navigation history stack (never jump directly to Dashboard unless root)
      if (navStackRef.current.length > 1 || activeModule !== 'dashboard') {
        e.preventDefault();
        e.stopImmediatePropagation();
        stepBackHandlerRef.current({ fromPopState: false });
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleGlobalEscape);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleGlobalEscape);
    };
  }, [
    currentUser,
    activeModule,
    isWorkspaceDirty,
    erpStore.openedBranchId,
    pendingNavConfirm,
    branchExitConfirm,
    logoutModalOpen,
    logoutBusy,
    isGlobalScannerOpen,
    sidebarOpen,
  ]);

  // Periodic Session Sliding Renewal & Timeout Enforcement
  useEffect(() => {
    if (!currentUser) return;
    const timer = setInterval(() => {
      const sess = loadAuthSession();
      if (!sess) {
        setCurrentUser(null);
        return;
      }
      if (sess.rememberMe) {
        refreshAuthSession();
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [currentUser]);

  // 15-minute Branch Presence Heartbeat while logged in & tab is visible (cuts broadcast read/write amplification 3x)
  useEffect(() => {
    if (!currentUser) return;
    const resolveTargetBranch = () =>
      erpStore.activeBranchId === 'ALL'
        ? erpStore.getDefaultBranchId(currentUser.branchId)
        : erpStore.activeBranchId;
    const sendHeartbeatIfVisible = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (erpStore.isQuotaCircuitOpen()) return;
      void erpStore.recordBranchHeartbeat(currentUser, resolveTargetBranch());
    };
    sendHeartbeatIfVisible();
    const hbTimer = setInterval(sendHeartbeatIfVisible, 900_000);
    return () => clearInterval(hbTimer);
  }, [currentUser?.id, erpStore.activeBranchId]);

  // Global Instant Language & Theme Context (ar=RTL, en/ne/hi=LTR)
  const { language: activeUiLang, setLanguage: setGlobalLanguage, t, tr, dir, isRtl, translateRole } = useLanguage();
  const activePrefs = {
    ...DEFAULT_USER_PREFERENCES,
    ...(currentUser?.preferences || {}),
    themeMode: currentUser?.preferences?.themeMode || guestThemeMode || 'dark',
  };

  useEffect(() => {
    const mode = activePrefs.themeMode || 'dark';
    const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const applyTheme = () => {
      applyDocumentTheme(mode);
      document.documentElement.dataset.fontSize = activePrefs.fontSize || 'md';
      document.documentElement.dataset.density = activePrefs.tableDensity || 'comfortable';
      document.documentElement.dataset.uiAnimations = activePrefs.uiAnimations || 'smooth';
      document.documentElement.dataset.liquidGlass = activePrefs.liquidGlassEffect || 'on';
    };
    applyTheme();
    persistLocalThemeMode(mode);
    if (mode === 'system' && media) {
      media.addEventListener('change', applyTheme);
      return () => media.removeEventListener('change', applyTheme);
    }
  }, [
    activePrefs.themeMode,
    activePrefs.fontSize,
    activePrefs.tableDensity,
    activePrefs.uiAnimations,
    activePrefs.liquidGlassEffect,
  ]);

  // Strictly lock every non-Admin user (Salesman, Supervisor, Driver, etc.) to their single assigned branch
  useEffect(() => {
    if (!currentUser || isAdminRole(currentUser.role)) return;
    const lockedBr = erpStore.getLockedBranchIdForUser(currentUser) || erpStore.getDefaultBranchId();
    if (erpStore.activeBranchId !== lockedBr || erpStore.openedBranchId !== null) {
      erpStore.activeBranchId = lockedBr;
      erpStore.openedBranchId = null;
      updateAuthSessionBranch(lockedBr);
      setTick((t) => t + 1);
    }
  }, [currentUser, erpStore.activeBranchId, erpStore.openedBranchId]);

  const handleAuthenticated = (
    user: EmployeeUser,
    loginFlow: 'admin' | 'staff' | 'supervisor' | 'driver',
    branchId: string,
    rememberMe = true
  ) => {
    const baseMs = Math.max(5, erpStore.settings.sessionTimeoutMinutes || 480) * 60_000;
    const timeoutMs = rememberMe ? 30 * 24 * 60 * 60_000 : baseMs;
    setForcedLogoutNotice(null);

    const isAdminUser = isAdminRole(user.role);
    const resolvedBranchId = isAdminUser
      ? loginFlow === 'admin'
        ? 'ALL'
        : branchId && branchId !== 'ALL'
        ? erpStore.resolveCanonicalBranchId(branchId)
        : 'ALL'
      : erpStore.getLockedBranchIdForUser(user, branchId) || erpStore.getDefaultBranchId();

    sessionBranchRestoredForUserRef.current = user.id;
    saveAuthSession(
      {
        userId: user.id,
        role: user.role,
        branchId: resolvedBranchId,
        loginFlow,
        loggedInAt: getQatarNowIso(),
        expiresAt: Date.now() + timeoutMs,
        rememberMe,
        sessionVersion: user.sessionVersion || 1,
      },
      rememberMe
    );

    if (isAdminUser) {
      if (resolvedBranchId === 'ALL') {
        erpStore.closeBranchWorkspace(user.role);
      } else {
        erpStore.openBranchWorkspace(resolvedBranchId, user.name, user.role);
      }
      erpStore.setSessionScope(user.role, resolvedBranchId, undefined, true, user.id, user);
    } else {
      erpStore.activeBranchId = resolvedBranchId;
      erpStore.openedBranchId = null;
      erpStore.setSessionScope(user.role, resolvedBranchId, [resolvedBranchId], false, user.id, user);
    }

    try {
      const storedLang = localStorage.getItem(UI_LANGUAGE_STORAGE_KEY);
      const userLang = user.preferences?.uiLanguage || user.preferredLanguage;
      if (!storedLang && userLang) {
        setGlobalLanguage(userLang);
      }
    } catch {}
    setIsWorkspaceDirty(false);
    setBranchExitConfirm(null);
    navStackRef.current = [createRootNavEntry()];
    subViewStepBackRef.current = null;
    setSettingsInitialSection(undefined);
    setCurrentUser({ ...user });
    setActiveModule('dashboard');
  };

  const executeLogoutDirect = () => {
    if (currentUser) {
      erpStore.addAuditLog(
        'USER_LOGOUT',
        'security',
        currentUser.id,
        `${currentUser.name} logged out`,
        currentUser.name,
        currentUser.role,
        erpStore.activeBranchId
      );
    }
    exitingIntentionallyRef.current = true;
    sessionBranchRestoredForUserRef.current = null;
    clearAuthSession();
    clearAllViewStates();
    lastClickedSidebarModuleRef.current = null;
    void erpStore.clearActiveFirestoreSession();
    erpStore.openedBranchId = null;
    setIsWorkspaceDirty(false);
    setBranchExitConfirm(null);
    navStackRef.current = [createRootNavEntry()];
    subViewStepBackRef.current = null;
    setSettingsInitialSection(undefined);
    setLogoutModalOpen(false);
    setLogoutNotice(null);
    setLogoutStageMessage('');
    setCurrentUser(null);
    setSidebarOpen(false);
    setAccessBanner(null);
    window.setTimeout(() => {
      exitingIntentionallyRef.current = false;
    }, 500);
  };

  const [exitLocalFolder, setExitLocalFolder] = useState<LocalBackupFolderStatus | null>(null);

  const handleRequestLogout = () => {
    setLogoutNotice(null);
    setLocalBackupState('idle');
    setCloudBackupState('idle');
    setLogoutFallbackReady(false);
    setLogoutStageMessage('');
    setLogoutModalOpen(true);
    void getSavedLocalBackupFolder().then(setExitLocalFolder).catch(() => {});
  };

  const handleSelectFolderInExitModal = async () => {
    setLogoutNotice(null);
    try {
      const status = await selectLocalBackupFolder();
      setExitLocalFolder(status);
      setLogoutNotice(`Local Backup Folder selected: "${status.folderName}".`);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setLogoutNotice(err?.message || 'Unable to select local backup folder.');
      }
    }
  };

  const withBoundedTimeout = async <T,>(
    promise: Promise<T>,
    timeoutMs: number,
    fallbackValue: T
  ): Promise<T> => {
    let timerId: number | null = null;
    try {
      return await Promise.race([
        promise,
        new Promise<T>((resolve) => {
          timerId = window.setTimeout(() => resolve(fallbackValue), timeoutMs);
        }),
      ]);
    } catch {
      return fallbackValue;
    } finally {
      if (timerId !== null) window.clearTimeout(timerId);
    }
  };

  const handleBackupAndLogout = async () => {
    if (!currentUser || logoutInProgressRef.current) return;
    logoutInProgressRef.current = true;
    setLogoutBusy(true);
    setLogoutNotice(null);
    setLogoutFallbackReady(false);
    setLocalBackupState('saving');
    setCloudBackupState('idle');
    setLogoutStageMessage('1/2 Saving Local JSON & IndexedDB Backup...');
    let savingToastId: string | undefined;
    let terminalEmitted = false;
    let localDone = false;
    let localMode: 'folder' | 'download' | 'skipped' = 'skipped';
    let localFileName = '';
    let localFolderName = '';
    try {
      savingToastId = emitSaveStatus('saving', 'Saving Local & Firestore Backup Before Exit… Please Wait');

      // Step 1: Flush audit logs & full IndexedDB snapshot (bounded timeout)
      await withBoundedTimeout(erpStore.flushAuditLogBatch(), 3000, undefined);
      await withBoundedTimeout(erpStore.flushOfflineSnapshotNow(), 4000, false);

      // Step 1B: Guaranteed Local JSON Backup (PC Folder or automatic .json file download fallback)
      const jsonSnapshot = erpStore.exportFullDatabase();
      const backupFileName = buildBackupFileName('MY_ERP_SHOP_ExitBackup');
      const localRes = await withBoundedTimeout(
        writeBackupToLocalFolder(jsonSnapshot, {
          allowDownloadFallback: true,
          requestPermissionIfNeeded: true,
          fileName: backupFileName,
        }),
        9000,
        {
          ok: false,
          mode: 'skipped' as const,
          fileName: backupFileName,
          message: 'Folder write timed out — falling back to automatic JSON download.',
        }
      );

      if (localRes.ok) {
        localDone = true;
        localMode = localRes.mode;
        localFileName = localRes.fileName || backupFileName;
        localFolderName = localRes.folderName || '';
      } else {
        // Explicit guaranteed local JSON download fallback so local backup never skips
        try {
          triggerLocalFileDownload(backupFileName, jsonSnapshot);
          localDone = true;
          localMode = 'download';
          localFileName = backupFileName;
        } catch {
          localDone = false;
        }
      }
      setLocalBackupState(localDone ? 'done' : 'error');

      // Step 2: Online Firestore Cloud Backup (flush pending offline queue + save Firestore backup doc)
      setCloudBackupState('saving');
      setLogoutStageMessage('2/2 Syncing & Saving Online Firestore Cloud Backup...');
      let firestoreSynced = false;
      let queuedOffline = false;
      const canCreateBackupRecord = !isReadOnlySupervisor(currentUser.role) && currentUser.role !== 'driver';

      if (erpStore.isOnline) {
        await withBoundedTimeout(erpStore.flushOfflineQueue(), 12000, undefined);
        if (canCreateBackupRecord) {
          const cloudRec = await withBoundedTimeout(
            erpStore.createCloudBackup('manual', currentUser.name, currentUser.role),
            25000,
            null
          );
          if (cloudRec) {
            firestoreSynced = true;
            setCloudBackupState('done');
          } else {
            // Firestore failed while online — safely queue offline copy in IndexedDB, but DO NOT auto-exit silently
            await withBoundedTimeout(
              erpStore.queueOfflineCloudBackup('manual', currentUser.name, currentUser.role),
              3000,
              null
            );
            queuedOffline = true;
            setCloudBackupState('error');
          }
        } else {
          firestoreSynced = erpStore.getPendingSyncCount() === 0;
          setCloudBackupState(firestoreSynced ? 'done' : 'error');
        }
      } else {
        // Device is genuinely offline — queue cloud backup into IndexedDB so it auto-syncs when reconnected
        if (canCreateBackupRecord) {
          await withBoundedTimeout(
            erpStore.queueOfflineCloudBackup('manual', currentUser.name, currentUser.role),
            3000,
            null
          );
        }
        queuedOffline = true;
        setCloudBackupState('queued');
      }

      // Final IndexedDB snapshot flush so backup metadata / offline queue is safely persisted
      await withBoundedTimeout(erpStore.flushOfflineSnapshotNow(), 3000, false);

      // STRICT BLOCKING CHECK:
      // Online exit requires BOTH Local JSON AND Online Firestore Cloud Backup to succeed.
      // Offline exit requires BOTH Local JSON AND IndexedDB Offline Queue to succeed.
      if (!localDone) {
        terminalEmitted = true;
        emitSaveStatus('failed', 'Local JSON backup failed — please retry before exiting.');
        setLogoutNotice('Local JSON backup failed to write. Please click "Retry Dual Backup" or select a writable backup folder.');
        return;
      }

      if (erpStore.isOnline && !firestoreSynced) {
        const failureDetail = erpStore.lastBackupError ? ` (${erpStore.lastBackupError})` : '';
        terminalEmitted = true;
        emitSaveStatus('failed', `Online Firestore backup did not finish${failureDetail}`);
        setLogoutNotice(
          `Local JSON backup is saved and a copy was queued in IndexedDB, but Online Firestore Cloud Backup did not finish${failureDetail}. Click "Retry Dual Backup" to complete cloud sync before exiting.`
        );
        setLogoutFallbackReady(queuedOffline || !canCreateBackupRecord);
        return;
      }

      terminalEmitted = true;
      executeLogoutDirect();
    } catch {
      await withBoundedTimeout(erpStore.flushOfflineSnapshotNow(), 2500, false);
      setLocalBackupState(localDone ? 'done' : 'error');
      setCloudBackupState('error');
      terminalEmitted = true;
      emitSaveStatus('failed', 'Backup interrupted — click Retry Dual Backup before exiting');
      setLogoutNotice('Dual backup was interrupted. Click "Retry Dual Backup" to complete Local JSON & Firestore backup.');
      setLogoutFallbackReady(localDone);
    } finally {
      if (!terminalEmitted && savingToastId) {
        clearSaveStatus(savingToastId);
      }
      setLogoutBusy(false);
      setLogoutStageMessage('');
      logoutInProgressRef.current = false;
    }
  };

  // Safety escape: if session hydration stalls on a restricted browser/network, surface escape button within 5s
  useEffect(() => {
    if (!pendingSession || currentUser || erpStore.offlineHydrated || erpStore.initialized) {
      setSessionRestoreStalled(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setSessionRestoreStalled(true);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [pendingSession, currentUser, erpStore.offlineHydrated, erpStore.initialized]);

  // Preserve left sidebar & main viewport scroll positions seamlessly when returning from full-screen modules
  useLayoutEffect(() => {
    if (!currentUser) return;
    const inFullScreen = FULLSCREEN_MODULES.includes(activeModule);

    const restoreSidebar = (shouldFocusItem = false) => {
      if (inFullScreen) return;
      if (sidebarNavRef.current && savedSidebarScrollTopRef.current > 0) {
        sidebarNavRef.current.scrollTop = savedSidebarScrollTopRef.current;
      }
      if (sidebarAsideRef.current && savedMobileSidebarScrollTopRef.current > 0) {
        sidebarAsideRef.current.scrollTop = savedMobileSidebarScrollTopRef.current;
      }
      if (shouldFocusItem && lastClickedSidebarModuleRef.current && sidebarNavRef.current) {
        const btn = sidebarNavRef.current.querySelector<HTMLElement>(
          `[data-sidebar-module="${lastClickedSidebarModuleRef.current}"]`
        );
        if (btn) {
          try {
            btn.focus({ preventScroll: true });
          } catch {
            // Ignore focus error
          }
        }
      }
    };

    const shouldFocusSidebar = pendingSidebarFocusRestoreRef.current;
    restoreSidebar(false);

    const targetMainScroll = pendingMainScrollRestoreRef.current;
    if (targetMainScroll !== null && mainScrollRef.current) {
      mainScrollRef.current.scrollTop = targetMainScroll;
    }

    if (!inFullScreen || targetMainScroll !== null) {
      const rafId = window.requestAnimationFrame(() => {
        restoreSidebar(shouldFocusSidebar);
        if (targetMainScroll !== null && mainScrollRef.current) {
          mainScrollRef.current.scrollTop = targetMainScroll;
        }
      });
      pendingMainScrollRestoreRef.current = null;
      pendingSidebarFocusRestoreRef.current = false;
      return () => window.cancelAnimationFrame(rafId);
    }
    pendingMainScrollRestoreRef.current = null;
    pendingSidebarFocusRestoreRef.current = false;
  }, [currentUser, activeModule, sidebarOpen]);

  // LOGIN-FIRST SECURITY GATE (wait briefly if hydration still restoring remembered session)
  if (!currentUser) {
    if (pendingSession && !erpStore.offlineHydrated && !erpStore.initialized) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6 text-center gap-4" dir={dir}>
          <div>
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-cyan-500 to-blue-600 text-white flex items-center justify-center font-black text-base shadow-lg mb-3 mx-auto animate-pulse">
              ERP
            </div>
            <p className="text-sm font-black text-slate-900 dark:text-white">{t('Restoring Encrypted Session...')}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t('Syncing branch workspace & cloud credentials')}</p>
          </div>
          <div className="w-full max-w-lg text-left">
            <CloudLoadDiagnosticBanner
              compact
              onConnectCloud={async () => {
                await erpStore.signInCloudWithGoogle(undefined, undefined, true);
              }}
            />
          </div>
          {sessionRestoreStalled && (
            <button
              type="button"
              onClick={() => {
                setPendingSession(null);
                setSessionRestoreStalled(false);
              }}
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-black hover:opacity-90 transition"
            >
              {t('Continue to Login Screen')}
            </button>
          )}
        </div>
      );
    }
    return (
      <LoginScreen
        onAuthenticated={handleAuthenticated}
        themeMode={guestThemeMode}
        onToggleTheme={handleSetGuestTheme}
        sessionNotice={forcedLogoutNotice}
      />
    );
  }

  const isSuper = isSuperAdmin(currentUser.role);
  const isAdmin = isAdminRole(currentUser.role);
  const isSupervisor = isReadOnlySupervisor(currentUser.role);
  const supPerms = currentUser.supervisorPermissions;
  const lockedUserBranchId = isAdmin
    ? null
    : erpStore.getLockedBranchIdForUser(currentUser) || erpStore.getDefaultBranchId();
  const effectiveHeaderBranchId = isAdmin
    ? erpStore.openedBranchId && erpStore.openedBranchId !== 'ALL'
      ? erpStore.openedBranchId
      : erpStore.activeBranchId && erpStore.activeBranchId !== 'ALL'
      ? erpStore.activeBranchId
      : 'ALL'
    : lockedUserBranchId || erpStore.getDefaultBranchId();
  const isAllBranchesSelected = isAdmin && effectiveHeaderBranchId === 'ALL';
  const headerSelectableBranches = isAdmin
    ? erpStore.branches.filter((b) => !b.isDeleted)
    : erpStore.getAuthorizedBranches(currentUser);
  const isDarkActive =
    activePrefs.themeMode === 'dark' ||
    (activePrefs.themeMode === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const handleQuickThemeToggle = () => {
    const nextTheme: ThemeMode = isDarkActive ? 'light' : 'dark';
    setGuestThemeMode(nextTheme);
    persistLocalThemeMode(nextTheme);
    applyDocumentTheme(nextTheme);
    const updated = erpStore.updateUserPreferences(currentUser.id, { themeMode: nextTheme });
    if (updated) {
      setCurrentUser({ ...updated, preferences: updated.preferences ? { ...updated.preferences } : undefined });
    } else {
      setCurrentUser((prev) =>
        prev
          ? {
              ...prev,
              preferences: {
                ...DEFAULT_USER_PREFERENCES,
                ...(prev.preferences || {}),
                themeMode: nextTheme,
              },
            }
          : prev
      );
    }
  };

  const handleToggleGlobalHideCost = () => {
    if (!isAdmin || isSupervisor) return;
    erpStore.toggleHideCostGlobally(!erpStore.settings.hideCostGlobally, currentUser.name, currentUser.role);
  };

  // Strict Role Isolation: Drivers see ONLY DriverPortalView (no ERP sidebar, costs, profits, or admin tools)
  if (currentUser.role === 'driver') {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
        <CloudLoadDiagnosticBanner
          currentUser={currentUser}
          onConnectCloud={async () => {
            await erpStore.signInCloudWithGoogle(currentUser.role, currentUser.name, true);
          }}
        />
        <div className="flex-1 min-h-0">
          <DriverPortalView
            currentUser={currentUser}
            themeMode={activePrefs.themeMode || 'dark'}
            onToggleTheme={handleQuickThemeToggle}
            onLogout={handleRequestLogout}
          />
        </div>
      </div>
    );
  }

  // Ordered Enterprise Sidebar Menu Items (Numbered Dynamically Per User After Permission Filtering)
  const menuItems: MenuEntry[] = [
    { id: 'dashboard', label: tr.nav.dashboard, icon: LayoutDashboard },
    { id: 'sales_billing', label: tr.nav.sales_billing, icon: ShoppingBag, highlight: true },
    { id: 'mobile_accessories', label: tr.nav.mobile_accessories, icon: Smartphone },
    { id: 'watch_module', label: tr.nav.watch_module, icon: Watch },
    { id: 'mobile_repairing', label: tr.nav.mobile_repairing || t('Mobile Repairing'), icon: Wrench },
    { id: 'mobile_service', label: tr.nav.mobile_service, icon: FileText },
    { id: 'purchase_management', label: tr.nav.purchase_management, icon: ShoppingCart },
    { id: 'purchase_returns', label: tr.nav.purchase_returns, icon: RotateCcw },
    { id: 'sales_returns', label: tr.nav.sales_returns, icon: RotateCcw },
    { id: 'inventory', label: tr.nav.inventory, icon: Package },
    { id: 'stock_checking', label: tr.nav.stock_checking || t('Stock Checking / Physical Verification'), icon: ClipboardCheck },
    { id: 'branch_transfers', label: tr.nav.branch_transfers || t('Branch Stock Transfer'), icon: ArrowLeftRight },
    { id: 'barcode_mgmt', label: tr.nav.barcode_mgmt, icon: Package },
    { id: 'customers', label: tr.nav.customers, icon: Users },
    { id: 'suppliers', label: tr.nav.suppliers, icon: Building2 },
    { id: 'customer_dues', label: tr.nav.customer_dues, icon: HandCoins },
    { id: 'supplier_payments', label: tr.nav.supplier_payments, icon: ReceiptText },
    { id: 'party_statement', label: tr.nav.party_statement || t('Statement of Account'), icon: FileSpreadsheet },
    { id: 'driver_collection', label: tr.nav.driver_collection, icon: Truck },
    { id: 'warranty_collection', label: tr.nav.warranty_collection, icon: ShieldCheck },
    { id: 'cashbook', label: tr.nav.cashbook, icon: BookOpen },
    { id: 'daily_cash', label: tr.nav.daily_cash, icon: Wallet, alwaysOn: true },
    { id: 'recharge_management', label: tr.nav.recharge_management || t('Recharge Management'), icon: Radio },
    { id: 'shop_money_access', label: tr.nav.shop_money_access || t('Shop Money Access'), icon: Coins, alwaysOn: true },
    { id: 'expenses', label: tr.nav.expenses, icon: CreditCard },
    { id: 'employees', label: tr.nav.employees, icon: UserCheck },
    { id: 'salary_advance', label: tr.nav.salary_advance, icon: Banknote },
    { id: 'branch_management', label: tr.nav.branch_management, icon: GitBranch, adminOnly: true },
    { id: 'reports', label: tr.nav.reports, icon: TrendingUp },
    { id: 'stock_history', label: tr.nav.stock_history, icon: History },
    { id: 'role_management', label: tr.nav.role_management, icon: Shield, adminOnly: true },
    { id: 'settings', label: tr.nav.settings, icon: Settings },
    { id: 'audit_logs', label: tr.nav.audit_logs, icon: FileSearch, adminOnly: true },
    { id: 'backup_restore', label: tr.nav.backup_restore, icon: DatabaseBackup },
    { id: 'about_me', label: tr.nav.about_me, icon: User },
  ];

  // Legacy/shortcut module aliases map seamlessly to primary permission groups
  const resolvePermissionKey = (moduleId: ModuleId): ModuleId => {
    const map: Partial<Record<ModuleId, ModuleId>> = {
      invoice: 'sales_billing',
      mobile_sales: 'sales_billing',
      watch_sales: 'sales_billing',
      mobile_phones: 'inventory',
      watches: 'inventory',
      mobile_purchase: 'purchase_management',
      watch_purchase: 'purchase_management',
      repair_service: 'mobile_service',
      service_management: 'mobile_service',
      warranty_management: 'mobile_service',
      sales_reports: 'reports',
      profit_reports: 'audit_logs',
      barcode_mgmt: 'inventory',
      stock_adjustments: 'inventory',
      sales_return: 'sales_returns',
      item_profiles: 'reports',
      party_statement: 'customers',
    };
    return map[moduleId] || moduleId;
  };

  const canAccess = (moduleId: ModuleId): boolean => {
    if (isSuper) return true;
    const key = resolvePermissionKey(moduleId);
    if (moduleId === 'warranty_collection' && currentUser.role === 'salesman' && erpStore.settings.salesmanWarrantyCollectionEnabled === false) {
      return false;
    }
    if (moduleId === 'profit_reports' && !erpStore.canViewProfit(currentUser.role)) return false;
    if (key === 'backup_restore') {
      return currentUser.role !== 'driver';
    }
    if (['branch_management', 'role_management', 'employees', 'audit_logs'].includes(key) && !isAdmin) {
      // Allow only if an explicit Custom Role grants view access to this module
      if (currentUser.customRoleId) {
        return erpStore.getEffectiveModuleAccess(currentUser, key, 'view');
      }
      return false;
    }
    if (isSupervisor) {
      if (moduleId === 'driver_collection') {
        return !supPerms || supPerms.viewBranchCollections !== false || Boolean(currentUser.allowedModules?.includes('driver_collection'));
      }
      if (moduleId === 'warranty_collection') {
        return !supPerms || supPerms.receiveWarrantyItems !== false || supPerms.manageWarrantyTransfers !== false || Boolean(currentUser.allowedModules?.includes('warranty_collection'));
      }
      if (moduleId === 'stock_checking' || moduleId === 'branch_transfers') {
        return true;
      }
    }
    if (moduleId === 'shop_money_access') {
      return erpStore.getShopMoneyAccessPermissionsForUser(currentUser).view;
    }
    if (currentUser.customRoleId) {
      return erpStore.getEffectiveModuleAccess(currentUser, moduleId, 'view') || erpStore.getEffectiveModuleAccess(currentUser, key, 'view');
    }
    if (moduleId === 'mobile_repairing') {
      if (
        currentUser.allowedModules?.includes('mobile_repairing') ||
        currentUser.allowedModules?.includes('mobile_service') ||
        currentUser.allowedModules?.includes('sales_billing') ||
        currentUser.allowedModules?.includes('inventory')
      ) {
        return true;
      }
    }
    if (moduleId === 'no_stock_service') {
      if (
        currentUser.allowedModules?.includes('no_stock_service') ||
        currentUser.allowedModules?.includes('sales_billing') ||
        currentUser.allowedModules?.includes('mobile_service') ||
        currentUser.allowedModules?.includes('inventory')
      ) {
        return true;
      }
    }
    if (moduleId === 'supplier_payments' && currentUser.role !== 'driver') {
      if (
        currentUser.allowedModules?.includes('supplier_payments') ||
        currentUser.allowedModules?.includes('suppliers') ||
        currentUser.allowedModules?.includes('daily_cash') ||
        currentUser.allowedModules?.includes('sales_billing')
      ) {
        return true;
      }
    }
    if (moduleId === 'party_statement' && currentUser.role !== 'driver') {
      if (
        isSupervisor ||
        currentUser.role === 'accountant' ||
        currentUser.allowedModules?.includes('party_statement') ||
        currentUser.allowedModules?.includes('customers') ||
        currentUser.allowedModules?.includes('suppliers') ||
        currentUser.allowedModules?.includes('supplier_payments') ||
        currentUser.allowedModules?.includes('cashbook') ||
        currentUser.allowedModules?.includes('reports')
      ) {
        return true;
      }
    }
    if (moduleId === 'recharge_management' && currentUser.role !== 'driver') {
      if (
        isAdmin ||
        isSupervisor ||
        currentUser.role === 'accountant' ||
        currentUser.role === 'salesman' ||
        currentUser.allowedModules?.includes('recharge_management')
      ) {
        return true;
      }
    }
    if (currentUser.allowedModules?.includes(moduleId)) return true;
    return currentUser.allowedModules?.includes(key) || false;
  };

  const ADMIN_OVERVIEW_ALLOWED: ModuleId[] = [
    'dashboard',
    'recharge_management',
    'shop_money_access',
    'party_statement',
    'branch_management',
    'employees',
    'role_management',
    'reports',
    'sales_reports',
    'profit_reports',
    'item_profiles',
    'settings',
    'audit_logs',
    'backup_restore',
    'about_me',
  ];

  const isAdminOverviewMode = isAdmin && !erpStore.openedBranchId;
  const displayedMenuItems = isAdminOverviewMode
    ? menuItems.filter((item) => ADMIN_OVERVIEW_ALLOWED.includes(item.id))
    : menuItems;

  const isFullScreenWorkspace = FULLSCREEN_MODULES.includes(activeModule);
  const isPosScreenModule = [
    'sales_billing',
    'invoice',
    'mobile_sales',
    'watch_sales',
    'mobile_accessories',
    'watch_module',
  ].includes(activeModule);
  const isPurchaseScreenModule = [
    'purchase_management',
    'mobile_purchase',
    'watch_purchase',
  ].includes(activeModule);
  const isPaymentVoucherModule = activeModule === 'supplier_payments';
  const isStatementOfAccountModule = activeModule === 'party_statement';
  const isRechargeRegisterModule = activeModule === 'recharge_management';
  const isStockMasterModule = ['inventory', 'mobile_phones', 'watches'].includes(activeModule);
  const lockDesktopPosViewport =
    isStatementOfAccountModule ||
    isPaymentVoucherModule ||
    isRechargeRegisterModule ||
    (isPosScreenModule && viewportSize.width >= 768) ||
    (isPurchaseScreenModule && viewportSize.width >= 768 && viewportSize.height >= 580) ||
    (isStockMasterModule && viewportSize.width >= 768);

  const requestBranchExit = (targetAction: 'dashboard' | 'switch_branch', targetBranchId?: string) => {
    setBranchExitConfirm({ targetAction, targetBranchId });
  };

  const resetNavStackToDashboard = () => {
    navStackRef.current = [createRootNavEntry()];
    subViewStepBackRef.current = null;
    setSettingsInitialSection(undefined);
    setAccessBanner(null);
    setIsWorkspaceDirty(false);
    setActiveModule('dashboard');
    setSidebarOpen(false);
    if (typeof window !== 'undefined') {
      window.history.replaceState(
        {
          erpNav: true,
          depth: 0,
          module: 'dashboard',
          branchWorkspace: erpStore.openedBranchId || undefined,
        },
        ''
      );
    }
  };

  const confirmBranchExit = () => {
    if (!branchExitConfirm) return;
    setIsWorkspaceDirty(false);
    if (branchExitConfirm.targetAction === 'switch_branch' && branchExitConfirm.targetBranchId) {
      if (branchExitConfirm.targetBranchId === 'ALL') {
        erpStore.closeBranchWorkspace(currentUser.role);
      } else {
        erpStore.openBranchWorkspace(branchExitConfirm.targetBranchId, currentUser.name, currentUser.role);
      }
      resetNavStackToDashboard();
    } else {
      erpStore.closeBranchWorkspace(currentUser.role);
      resetNavStackToDashboard();
    }
    setBranchExitConfirm(null);
  };

  const getModuleScrollKey = (mod: ModuleId) =>
    `${erpStore.openedBranchId || erpStore.activeBranchId || 'ALL'}:${mod}`;

  const captureCurrentScrollPositions = () => {
    if (sidebarNavRef.current) {
      savedSidebarScrollTopRef.current = sidebarNavRef.current.scrollTop;
    }
    if (sidebarAsideRef.current) {
      savedMobileSidebarScrollTopRef.current = sidebarAsideRef.current.scrollTop;
    }
    if (mainScrollRef.current && !isFullScreenWorkspace) {
      moduleScrollPositionsRef.current[getModuleScrollKey(activeModule)] = mainScrollRef.current.scrollTop;
    }
  };

  const executeNavigate = (
    moduleId: ModuleId,
    recordId?: string,
    options?: { settingsSection?: SettingsSectionId }
  ) => {
    captureCurrentScrollPositions();
    if (recordId) {
      erpStore.setPendingDeepLink(moduleId, recordId);
    }
    if (moduleId === 'settings') {
      setSettingsInitialSection(options?.settingsSection);
    } else {
      setSettingsInitialSection(undefined);
    }

    const nextEntry: Omit<NavStackEntry, 'timestamp'> = {
      module: moduleId,
      settingsSection: moduleId === 'settings' ? options?.settingsSection : undefined,
    };
    const nextStack = pushNavStep(navStackRef.current, nextEntry);
    const didPush = nextStack.length !== navStackRef.current.length || nextStack[nextStack.length - 1]?.module !== activeModule;
    navStackRef.current = nextStack;

    if (typeof window !== 'undefined' && didPush) {
      window.history.pushState(
        {
          erpNav: true,
          depth: Math.max(0, nextStack.length - 1),
          module: moduleId,
          settingsSection: nextEntry.settingsSection,
          branchWorkspace: erpStore.openedBranchId || undefined,
        },
        ''
      );
    }

    pendingMainScrollRestoreRef.current =
      moduleId === activeModule
        ? null
        : moduleId === 'dashboard'
        ? moduleScrollPositionsRef.current[getModuleScrollKey(moduleId)] ?? 0
        : 0;

    setAccessBanner(null);
    setIsWorkspaceDirty(false);
    setActiveModule(moduleId);
    setSidebarOpen(false);
  };

  const performStepBackNow = () => {
    captureCurrentScrollPositions();
    const { nextStack, target } = popNavStep(navStackRef.current);
    navStackRef.current = nextStack;
    if (target.module === 'settings') {
      setSettingsInitialSection(target.settingsSection);
    } else {
      setSettingsInitialSection(undefined);
    }
    pendingMainScrollRestoreRef.current =
      moduleScrollPositionsRef.current[getModuleScrollKey(target.module)] ?? 0;
    pendingSidebarFocusRestoreRef.current = target.module === 'dashboard' && Boolean(lastClickedSidebarModuleRef.current);
    setAccessBanner(null);
    setIsWorkspaceDirty(false);
    setActiveModule(target.module);
    setSidebarOpen(false);
  };

  const handleStepBack = (options?: { fromPopState?: boolean; confirmedClose?: boolean }) => {
    const fromPopState = Boolean(options?.fromPopState);
    const confirmedClose = Boolean(options?.confirmedClose);

    // 1. Always unwind active sub-view modals / detail panes / Settings sub-sections first (strictly 1 step)
    if (subViewStepBackRef.current && subViewStepBackRef.current()) {
      if (fromPopState && typeof window !== 'undefined') {
        window.history.pushState(
          {
            erpNav: true,
            depth: Math.max(0, navStackRef.current.length - 1),
            module: activeModule,
            branchWorkspace: erpStore.openedBranchId || undefined,
          },
          ''
        );
      }
      return;
    }

    // 2. If already at root Dashboard — never exit abruptly; always re-arm history guard and prompt explicit confirmation
    if (navStackRef.current.length <= 1 && activeModule === 'dashboard') {
      if (fromPopState && typeof window !== 'undefined') {
        window.history.pushState(
          {
            erpNav: true,
            depth: 0,
            module: 'dashboard',
            branchWorkspace: erpStore.openedBranchId || undefined,
          },
          ''
        );
        if (isAdmin && erpStore.openedBranchId) {
          setBranchExitConfirm({ targetAction: 'dashboard' });
        } else {
          handleRequestLogout();
        }
      }
      return;
    }

    // 3. Protect ANY dirty entry screen before stepping back; if clean/empty, go back directly with NO popup
    if (isWorkspaceDirty && !confirmedClose) {
      if (fromPopState && typeof window !== 'undefined') {
        window.history.pushState(
          {
            erpNav: true,
            depth: Math.max(0, navStackRef.current.length - 1),
            module: activeModule,
            branchWorkspace: erpStore.openedBranchId || undefined,
          },
          ''
        );
      }
      setPendingNavConfirm({ isStepBack: true });
      setSidebarOpen(false);
      return;
    }

    // 4. Pop strictly ONE step back to the immediate previous screen
    performStepBackNow();
  };

  stepBackHandlerRef.current = handleStepBack;

  const handleNavigate = (
    moduleId: ModuleId,
    recordId?: string,
    options?: { settingsSection?: SettingsSectionId }
  ) => {
    if (moduleId === ('security' as any) || moduleId === 'backup_restore') {
      // Allow security deep links cleanly
    }
    if (isAdminOverviewMode && !ADMIN_OVERVIEW_ALLOWED.includes(moduleId) && !ADMIN_OVERVIEW_ALLOWED.includes(resolvePermissionKey(moduleId))) {
      setAccessBanner(t('Please select and open a branch first before accessing Sales, Purchase, Stock, Daily Cash, or Party transactions.'));
      setTimeout(() => setAccessBanner(null), 5000);
      resetNavStackToDashboard();
      return;
    }
    if (!canAccess(moduleId)) {
      setAccessBanner(
        t('Access Restricted: Your current role ({role}) does not have permission for "{module}".', {
          role: translateRole(currentUser.role),
          module: moduleId.replace(/_/g, ' '),
        })
      );
      setTimeout(() => setAccessBanner(null), 5000);
      return;
    }
    if (moduleId !== activeModule && isWorkspaceDirty) {
      setPendingNavConfirm({ moduleId, recordId, settingsSection: options?.settingsSection });
      setSidebarOpen(false);
      return;
    }
    executeNavigate(moduleId, recordId, options);
  };

  const handleQuickBranchSelect = (nextBr: string) => {
    if (!nextBr) return;
    // STRICT BRANCH LOCK: Only Admin / Super Admin can switch branches or select All Branches
    if (!isAdmin) {
      setAccessBanner(t('Access Restricted: Only Admin / Super Admin can switch branches.'));
      setTimeout(() => setAccessBanner(null), 4000);
      return;
    }
    const hasUnsavedTransactionalDraft = isWorkspaceDirty && (isPosScreenModule || isPurchaseScreenModule || isPaymentVoucherModule || isRechargeRegisterModule);
    if (nextBr === 'ALL') {
      if (hasUnsavedTransactionalDraft && erpStore.openedBranchId) {
        requestBranchExit('switch_branch', 'ALL');
        return;
      }
      erpStore.closeBranchWorkspace(currentUser.role);
      if (!ADMIN_OVERVIEW_ALLOWED.includes(activeModule) && !ADMIN_OVERVIEW_ALLOWED.includes(resolvePermissionKey(activeModule))) {
        resetNavStackToDashboard();
      }
      setSidebarOpen(false);
      return;
    }
    if (hasUnsavedTransactionalDraft && erpStore.openedBranchId && nextBr !== erpStore.openedBranchId) {
      requestBranchExit('switch_branch', nextBr);
      return;
    }
    erpStore.openBranchWorkspace(nextBr, currentUser.name, currentUser.role);
    setSidebarOpen(false);
  };

  const handleCurrencyChange = (currency: CurrencyCode) => {
    if (!isAdmin || isSupervisor) return;
    erpStore.updateSettings({ currency }, currentUser.name, currentUser.role);
  };

  const sidebarWidthClass =
    activePrefs.sidebarAppearance === 'compact'
      ? 'w-60'
      : activePrefs.sidebarAppearance === 'expanded'
      ? 'w-80'
      : 'w-72';

  const filteredVisibleMenuItems = displayedMenuItems.filter((item) => canAccess(item.id));

  return (
    <CostVisibilityProvider currentUser={currentUser}>
    <CancelGuardProvider>
    <div
      className="h-[100dvh] w-full max-w-[100vw] overflow-hidden bg-transparent text-slate-900 dark:text-slate-100 flex flex-col antialiased"
      dir={dir}
    >
      {/* FULL-SCREEN WORKSPACE COMPACT BAR (For Sales/POS Billing & Purchase Entry) */}
      {isFullScreenWorkspace && !isStatementOfAccountModule && !isRechargeRegisterModule && (() => {
        const activeProfile = isAllBranchesSelected ? null : erpStore.getBranchProfile(effectiveHeaderBranchId);
        const currentBr = activeProfile?.branch || erpStore.branches.find((b) => b.id === effectiveHeaderBranchId);
        const activeDisplayTitle = isAllBranchesSelected
          ? tr.allBranches
          : activeProfile
          ? (activeProfile.shopName !== activeProfile.branchName
              ? `${activeProfile.shopName} · ${activeProfile.branchName} (${activeProfile.branchCode})`
              : `${activeProfile.shopName} (${activeProfile.branchCode})`)
          : currentBr
          ? `${currentBr.shopName || currentBr.name} (${currentBr.branchCode})`
          : erpStore.getBranchName(effectiveHeaderBranchId);
        return (
          <div className="no-print shrink-0 z-40 bg-slate-900/92 backdrop-blur-md text-white px-2.5 sm:px-3 py-1 flex items-center justify-between gap-2 border-b border-slate-700/70 shadow-sm text-xs">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <button
                type="button"
                onClick={() => handleStepBack()}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-800/85 hover:bg-slate-700 border border-slate-700 text-slate-100 font-bold flex items-center gap-1 liquid-glass-btn-press whitespace-nowrap"
              >
                <ArrowLeft className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
                <span className="hidden sm:inline">
                  {peekPreviousNavStep(navStackRef.current)?.module === 'dashboard'
                    ? t('Branch Dashboard')
                    : tr.back}
                </span>
                <span className="sm:hidden">{tr.back}</span>
              </button>
              <div className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-lg bg-cyan-950/90 border border-cyan-600/60 text-cyan-200 font-black min-w-0">
                {activeProfile?.logoUrl ? (
                  <img
                    src={activeProfile.logoUrl}
                    alt={activeProfile.shopName}
                    className="w-4 h-4 rounded object-contain bg-white p-[1px] shrink-0"
                  />
                ) : (
                  <GitBranch className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                )}
                <span className="truncate">
                  <span className="hidden md:inline">{t('Currently Working In')}: </span>
                  {activeDisplayTitle}
                </span>
              </div>
              {isWorkspaceDirty && (
                <span className="hidden sm:inline-flex shrink-0 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-bold">
                  {t('Unsaved Changes')}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <CostVisibilityToggleButton compact darkBar />
              <TotalSaleProfitToggleButton compact darkBar />
              {isAdmin && erpStore.openedBranchId && (
                <button
                  type="button"
                  onClick={() => requestBranchExit('dashboard')}
                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-cyan-50 text-slate-900 font-black flex items-center gap-1 shadow-sm transition whitespace-nowrap"
                >
                  <ArrowLeft className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
                  <span className="hidden sm:inline">{t('Back to Admin Dashboard')}</span>
                  <span className="sm:hidden">{t('Admin')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleRequestLogout}
                title={t('Logout')}
                aria-label={t('Logout')}
                className="lg:hidden px-2.5 py-1 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white font-bold flex items-center gap-1 transition whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('Logout')}</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* TOP BAR (Sticky/Pinned inside 100dvh flex shell; never overflows horizontally on small monitors) */}
      {!isFullScreenWorkspace && (() => {
        const activeBranchProfile = isAllBranchesSelected ? null : erpStore.getBranchProfile(effectiveHeaderBranchId);
        const headerBrandTitle = isAllBranchesSelected
          ? erpStore.settings.shopNameEn && erpStore.settings.shopNameEn !== 'MY ERP'
            ? erpStore.settings.shopNameEn
            : 'MY ERP SHOP'
          : activeBranchProfile
          ? activeBranchProfile.shopName
          : erpStore.settings.shopNameEn && erpStore.settings.shopNameEn !== 'MY ERP'
          ? erpStore.settings.shopNameEn
          : 'MY ERP SHOP';
        const activeBranchLabel = isAllBranchesSelected
          ? tr.allBranches
          : activeBranchProfile
          ? `${activeBranchProfile.branchName}${activeBranchProfile.branchCode ? ` (${activeBranchProfile.branchCode})` : ''}`
          : erpStore.getBranchName(effectiveHeaderBranchId);
        return (
          <header className="no-print shrink-0 z-30 lg:z-40 w-full max-w-full liquid-glass-topbar border-b border-slate-200/80 dark:border-slate-700/60 px-2.5 lg:px-3.5 py-1.5 flex items-center lg:flex-wrap justify-between gap-x-2 gap-y-1.5">
            <div className="flex items-center gap-2 min-w-0 flex-1 lg:flex-none lg:max-w-[260px] xl:max-w-[300px] overflow-hidden">
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                aria-label={sidebarOpen ? t('Close navigation menu') : t('Open navigation menu')}
                className="lg:hidden shrink-0 flex items-center justify-center w-9 h-9 rounded-xl liquid-glass-control border text-slate-700 dark:text-slate-200 liquid-glass-btn-press"
              >
                {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>

              {activeModule !== 'dashboard' && (
                <button
                  type="button"
                  onClick={() => handleStepBack()}
                  className="shrink-0 flex items-center justify-center gap-1 h-9 px-2 lg:px-2.5 rounded-xl liquid-glass-control border text-xs font-bold text-slate-800 dark:text-slate-100 liquid-glass-btn-press"
                  title={tr.back}
                >
                  <ArrowLeft className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
                  <span className="hidden sm:inline">{tr.back}</span>
                </button>
              )}

              <div
                onClick={() => handleNavigate('dashboard')}
                className="flex items-center gap-2 lg:gap-2.5 cursor-pointer min-w-0 overflow-hidden"
              >
                <SoftwareBrandLogo
                  size="sm"
                  alt="MY ERP SHOP"
                  className="shadow-md shadow-cyan-500/20 ring-1 ring-cyan-500/30"
                />
                {activeBranchProfile?.logoUrl && (
                  <img
                    src={activeBranchProfile.logoUrl}
                    alt={activeBranchProfile.shopName}
                    title={activeBranchProfile.shopName}
                    className="w-7 h-7 lg:w-8 lg:h-8 rounded-lg object-contain bg-white border border-slate-200 dark:border-slate-700 p-0.5 shrink-0"
                  />
                )}
                <div className="min-w-0 overflow-hidden">
                  <span className="font-bold text-slate-900 dark:text-white text-sm lg:text-base tracking-tight leading-none block truncate">
                    {headerBrandTitle}
                  </span>
                  <span className="text-[10px] text-cyan-700 dark:text-cyan-400 font-normal block leading-tight truncate lg:hidden">
                    {activeBranchLabel}
                  </span>
                  <span className="hidden lg:block text-[10px] text-cyan-700 dark:text-cyan-400 font-normal leading-tight truncate">
                    {isAllBranchesSelected
                      ? `${tr.allBranches} · ${t('Admin Control Center')}`
                      : `${activeBranchLabel}${activeBranchProfile?.phone ? ` · ${activeBranchProfile.phone}` : ''}`}
                  </span>
                </div>
              </div>
            </div>

            {/* Right Controls: Mobile stays compact single-row (no wrap/jump); Desktop (lg+) wraps cleanly inside viewport with zero overlap or clipping */}
            <div className="flex items-center lg:flex-wrap justify-end gap-1.5 min-w-0 shrink-0 lg:shrink lg:flex-1">
              {/* Mobile Quick POS Sale icon button (fixed size, non-wrapping) */}
              {!isAdminOverviewMode && canAccess('sales_billing') && (
                <button
                  type="button"
                  onClick={() => handleNavigate('sales_billing')}
                  title={t('Quick POS Sale')}
                  aria-label={t('Open POS Sale')}
                  className="lg:hidden flex items-center justify-center w-9 h-9 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow transition shrink-0"
                >
                  <ShoppingBag className="w-4 h-4" />
                </button>
              )}

              {/* Mobile Quick Shop Money Excess icon button (strictly hidden for unauthorized roles) */}
              {!isAdminOverviewMode && canAccess('shop_money_access') && (
                <button
                  type="button"
                  onClick={() => handleNavigate('shop_money_access')}
                  title={tr.nav.shop_money_access || t('Shop Money Excess')}
                  aria-label={tr.nav.shop_money_access || t('Shop Money Excess')}
                  className={`lg:hidden flex items-center justify-center w-9 h-9 rounded-xl shadow transition shrink-0 ${
                    activeModule === 'shop_money_access'
                      ? 'bg-teal-700 text-white ring-2 ring-teal-300'
                      : 'bg-teal-600 hover:bg-teal-500 text-white'
                  }`}
                >
                  <Coins className="w-4 h-4" />
                </button>
              )}

              {/* Multi-Branch Switcher (Admin/Super Admin only can switch; Non-admin strictly locked to own branch) */}
              <div className="hidden lg:flex items-center gap-1 liquid-glass-control border rounded-xl px-2 py-1 text-xs shrink-0">
                <GitBranch className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                <select
                  value={effectiveHeaderBranchId}
                  disabled={!isAdmin}
                  onChange={(e) => handleQuickBranchSelect(e.target.value)}
                  aria-label={t('Select Branch')}
                  className="bg-transparent text-slate-900 dark:text-white font-bold focus:outline-none disabled:opacity-90 disabled:cursor-default max-w-[140px] xl:max-w-[185px] truncate"
                >
                  {isAdmin && (
                    <option value="ALL" className="bg-white dark:bg-slate-900">{tr.allBranches}</option>
                  )}
                  {headerSelectableBranches.map((b) => (
                    <option key={b.id} value={b.id} className="bg-white dark:bg-slate-900">
                      {b.shopName?.trim() && b.shopName.trim().toLowerCase() !== b.name.trim().toLowerCase()
                        ? `${b.shopName.trim()} — ${b.name}`
                        : b.name} ({b.branchCode})
                    </option>
                  ))}
                </select>
              </div>

              {/* Per-User Quick Language Selector (Desktop lg+ in Header; Mobile in Sidebar Drawer) */}
              <div className="hidden lg:flex items-center gap-1 liquid-glass-control border rounded-xl px-2 py-1 text-xs shrink-0">
                <Languages className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                <select
                  value={activeUiLang}
                  onChange={(e) => {
                    const nextLang = e.target.value as Language;
                    setGlobalLanguage(nextLang, currentUser.id);
                    const updated = erpStore.employees.find((emp) => emp.id === currentUser.id);
                    if (updated) setCurrentUser({ ...updated });
                  }}
                  aria-label={t('Interface Language')}
                  className="bg-transparent text-slate-900 dark:text-white font-bold focus:outline-none text-[11px]"
                >
                  {UI_LANGUAGES_ORDERED.map((lang) => (
                    <option key={lang.id} value={lang.id} className="bg-white dark:bg-slate-900">
                      {lang.nativeLabel}
                    </option>
                  ))}
                </select>
              </div>

              {/* Active Display Currency Switcher (Desktop xl+ in Header; also in Sidebar below xl) */}
              <div className="hidden xl:flex items-center liquid-glass-control border rounded-xl p-0.5 text-[11px] font-mono font-bold ltr-keep shrink-0">
                {(['QAR', 'NPR', 'INR'] as CurrencyCode[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={!isAdmin || isSupervisor}
                    onClick={() => handleCurrencyChange(c)}
                    className={`px-1.5 py-1 rounded-lg liquid-glass-btn-press ${
                      erpStore.settings.currency === c
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-50'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>

              {/* Independent Purchase Cost (F11) & Aggregate Total Sale Profit Switches */}
              <div className="hidden lg:flex items-center gap-1.5 shrink-0">
                <CostVisibilityToggleButton compact />
                <TotalSaleProfitToggleButton compact />
              </div>

              {/* Quick POS Sale Button (Desktop lg+) */}
              {!isAdminOverviewMode && canAccess('sales_billing') && (
                <button
                  type="button"
                  onClick={() => handleNavigate('sales_billing')}
                  className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-black text-xs shadow liquid-glass-btn-press shrink-0"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>{t('POS Sale')}</span>
                </button>
              )}

              {/* Quick Shop Money Excess Button inside Branch Header (Desktop lg+, strictly hidden for unauthorized roles) */}
              {!isAdminOverviewMode && canAccess('shop_money_access') && (
                <button
                  type="button"
                  onClick={() => handleNavigate('shop_money_access')}
                  className={`hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl font-black text-xs shadow liquid-glass-btn-press shrink-0 ${
                    activeModule === 'shop_money_access'
                      ? 'bg-teal-700 text-white ring-2 ring-teal-300 dark:ring-teal-500/60'
                      : 'bg-teal-600 hover:bg-teal-500 text-white'
                  }`}
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>{tr.nav.shop_money_access || t('Shop Money Excess')}</span>
                </button>
              )}

              {/* Universal Real-Time Notification Bell (All Viewports) */}
              <NotificationBell currentUser={currentUser} onNavigate={handleNavigate} />

              {/* Per-User Light / Dark Mode Switch (All Viewports, compact fixed size on mobile) */}
              <button
                type="button"
                onClick={handleQuickThemeToggle}
                title={isDarkActive ? t('Switch to Light Mode') : t('Switch to Dark Mode')}
                aria-label={isDarkActive ? t('Switch to Light Mode') : t('Switch to Dark Mode')}
                className="flex items-center justify-center w-9 h-9 lg:w-auto lg:h-auto lg:p-2 rounded-xl liquid-glass-control border text-slate-700 dark:text-slate-200 liquid-glass-btn-press shrink-0"
              >
                {isDarkActive ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
              </button>

              <div className="hidden lg:flex items-center gap-2">
                <OfflineIndicator />
                <PWAInstallButton />
              </div>

              {/* Admin One-Time Google Cloud Connection (Super Admin Only — Hidden for Branch Accounts) */}
              {isSuper && !isSupervisor && (() => {
                const cloudActive = erpStore.isAdminCloudActive() || Boolean(erpStore.firebaseUser?.email);
                return (
                  <button
                    type="button"
                    disabled={cloudConnecting}
                    onClick={async () => {
                      if (cloudActive) {
                        handleNavigate('settings', undefined, { settingsSection: 'backup_restore' });
                        return;
                      }
                      setCloudConnecting(true);
                      try {
                        await erpStore.signInCloudWithGoogle(currentUser.role, currentUser.name);
                      } catch (err: any) {
                        if (!isPopupBlockedError(err)) {
                          setAccessBanner(err?.message || t('Google Cloud sign-in cancelled or failed.'));
                        }
                      } finally {
                        setCloudConnecting(false);
                      }
                    }}
                    title={
                      cloudActive
                        ? `${t('Permanent Cloud Connected')}: ${erpStore.adminCloudStatus.email || erpStore.firebaseUser?.email || erpStore.settings.adminCloudEmail || t('Admin Google Account')}`
                        : t('One-Time Admin Google Cloud Connection')
                    }
                    className={`hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition ${
                      cloudActive
                        ? erpStore.lastBackupError
                          ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300'
                          : 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-950/70 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/70'
                    }`}
                  >
                    {cloudActive ? (
                      <Cloud className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <CloudOff className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="hidden xl:inline">
                      {cloudConnecting
                        ? t('Connecting...')
                        : cloudActive
                        ? t('Cloud Connected')
                        : t('Connect Google Cloud')}
                    </span>
                  </button>
                );
              })()}

              {/* Signed-in Operator Badge (Desktop lg+) */}
              <div
                onClick={() => handleNavigate('about_me')}
                title={`${currentUser.name} (${translateRole(currentUser.role)})`}
                className="hidden lg:flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-300 dark:border-cyan-700/60 text-xs text-slate-900 dark:text-white cursor-pointer"
              >
                <div className="w-5 h-5 rounded-md bg-cyan-500 flex items-center justify-center text-[10px] font-black text-slate-950">
                  {currentUser.name.charAt(0)}
                </div>
                <div className={isRtl ? 'text-right' : 'text-left'}>
                  <span className="font-bold text-slate-900 dark:text-white block leading-none">{currentUser.name.split(' ')[0]}</span>
                  <span className="text-[9px] text-cyan-700 dark:text-cyan-400 uppercase font-semibold block leading-tight">
                    {translateRole(currentUser.role)}
                  </span>
                </div>
              </div>

              {/* Explicit Exit & Backup Button (Desktop + Mobile) */}
              <button
                type="button"
                onClick={handleRequestLogout}
                title={t('Exit & Backup Confirmation')}
                aria-label={t('Exit & Backup')}
                className="flex items-center justify-center gap-1.5 w-9 h-9 lg:w-auto lg:h-auto lg:px-2.5 lg:py-1.5 rounded-xl bg-rose-50/85 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900 border border-rose-300/80 dark:border-rose-700/60 text-rose-700 dark:text-rose-300 text-xs font-bold liquid-glass-btn-press shrink-0"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden lg:inline">{t('Exit & Backup')}</span>
              </button>
            </div>
          </header>
        );
      })()}

      {/* Opened Branch Workspace Top Banner (Hidden when full-screen bar already displays it) */}
      {!isFullScreenWorkspace && isAdmin && erpStore.openedBranchId && (() => {
        const wsBranch = erpStore.branches.find((b) => b.id === erpStore.openedBranchId);
        return (
          <div className="no-print bg-gradient-to-r from-cyan-700 via-blue-700 to-indigo-700 text-white px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-2 font-black">
              <GitBranch className="w-4 h-4 text-cyan-200 shrink-0" />
              <span>
                {t('Currently Working In')}: {wsBranch ? `${wsBranch.name} (${wsBranch.branchCode})` : erpStore.getBranchName(erpStore.openedBranchId)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {canAccess('shop_money_access') && activeModule !== 'shop_money_access' && (
                <button
                  type="button"
                  onClick={() => handleNavigate('shop_money_access')}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-teal-500 hover:bg-teal-400 text-white font-black text-[11px] shadow transition"
                >
                  <Coins className="w-3.5 h-3.5" />
                  {tr.nav.shop_money_access || t('Shop Money Excess')}
                </button>
              )}
              <button
                type="button"
                onClick={() => requestBranchExit('dashboard')}
                className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white text-slate-900 hover:bg-cyan-50 font-black text-[11px] shadow transition"
              >
                <ArrowLeft className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
                {t('Back to Admin Dashboard')}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Offline IndexedDB Sync Notice */}
      {!erpStore.isOnline && (
        <div className="no-print bg-amber-600 text-white px-4 py-2 text-xs flex items-center justify-center gap-2 font-bold">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {erpStore.settings.strictOnlineSync
              ? t('STRICT ONLINE CLOUD MODE ACTIVE: Internet connection lost. Reconnect to sync invoices, purchases, and stock with Cloud Firestore.')
              : t('OFFLINE WORKSPACE ACTIVE: Records are saved safely in IndexedDB offline queue and will auto-sync once internet reconnects.')}
          </span>
        </div>
      )}

      {/* Supervisor Global Read-Only Notice */}
      {isSupervisor && (
        <div className="no-print bg-amber-50 dark:bg-amber-950/90 border-b border-amber-300 dark:border-amber-500/40 px-4 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-center gap-2 font-semibold">
          <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>{t('SUPERVISOR READ-ONLY MODE: Monitoring active across permitted screens. Direct editing/deletion disabled; authorized verifications enabled.')}</span>
        </div>
      )}

      {/* Inline Access Warning Banner (replaces window.alert) */}
      {accessBanner && (
        <div className="no-print bg-rose-50 dark:bg-rose-950/90 border-b border-rose-300 dark:border-rose-500/50 px-4 py-2 text-xs text-rose-900 dark:text-rose-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{accessBanner}</span>
          </div>
          <button type="button" onClick={() => setAccessBanner(null)} className="text-rose-600 dark:text-rose-300 hover:text-rose-900 dark:hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Cloud Data Load Diagnostics & Safe Recovery Banner */}
      <CloudLoadDiagnosticBanner
        currentUser={currentUser}
        onOpenBackupRestore={
          isAdmin
            ? () => {
                setSettingsInitialSection('backup_restore');
                handleNavigate('backup_restore');
              }
            : undefined
        }
        onConnectCloud={async () => {
          if (cloudConnecting) return;
          setCloudConnecting(true);
          try {
            await erpStore.signInCloudWithGoogle(currentUser.role, currentUser.name, true);
          } catch (err: any) {
            if (!isPopupBlockedError(err)) {
              setAccessBanner(err?.message || t('Unable to connect Cloud Firestore account.'));
              setTimeout(() => setAccessBanner(null), 6000);
            }
            throw err;
          } finally {
            setCloudConnecting(false);
          }
        }}
      />

      {/* Electron Desktop & Cloud Auto-Update Notification Banner (Renders only when update active) */}
      <DesktopUpdateBanner
        currentUser={currentUser}
        onOpenUpdates={() => {
          setSettingsInitialSection('desktop_updates');
          handleNavigate('settings', undefined, { settingsSection: 'desktop_updates' });
        }}
      />

      {/* MAIN BODY (Locked inside 100dvh flex container so Sidebar & Header/Logout NEVER overflow or get cut off) */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* MOBILE SIDEBAR BACKDROP (Above sticky z-30 header, below z-50 drawer) */}
        {!isFullScreenWorkspace && sidebarOpen && (
          <div
            aria-hidden="true"
            onClick={() => setSidebarOpen(false)}
            className="no-print fixed inset-0 z-40 bg-slate-950/55 liquid-glass-backdrop lg:hidden"
          />
        )}

        {/* SIDEBAR (Full-height drawer on mobile; docked full-height scrollable column on lg+ desktop) */}
        {!isFullScreenWorkspace && (
        <aside
          ref={sidebarAsideRef}
          onScroll={(e) => {
            savedMobileSidebarScrollTopRef.current = e.currentTarget.scrollTop;
          }}
          aria-label={t('ERP Navigation Menu')}
          className={`no-print fixed top-0 ${
            isRtl ? 'right-0 border-l' : 'left-0 border-r'
          } h-[100dvh] z-50 overflow-y-auto overscroll-contain lg:static lg:h-full lg:z-auto lg:overflow-hidden shrink-0 ${sidebarWidthClass} liquid-glass-sidebar liquid-sidebar-drawer border-slate-200/80 dark:border-slate-700/60 flex flex-col ${
            sidebarOpen
              ? 'translate-x-0 shadow-2xl'
              : isRtl
              ? 'translate-x-full lg:translate-x-0'
              : '-translate-x-full lg:translate-x-0'
          }`}
        >
          {/* Mobile Drawer Top Header with Prominent Close (X) Button */}
          <div className="sticky top-0 z-10 shrink-0 px-4 py-3 border-b border-slate-200/80 dark:border-slate-700/60 liquid-glass-topbar flex items-center justify-between lg:hidden">
            <div className="flex items-center gap-2 min-w-0">
              <SoftwareBrandLogo
                size="sm"
                alt="MY ERP SHOP"
                className="w-7 h-7 lg:w-7 lg:h-7 ring-1 ring-cyan-500/30"
              />
              {!isAllBranchesSelected && erpStore.getBranchOwnLogoUrl(effectiveHeaderBranchId) && (
                <img
                  src={erpStore.getBranchOwnLogoUrl(effectiveHeaderBranchId)}
                  alt="Branch Logo"
                  className="w-6 h-6 rounded object-contain bg-white border border-slate-200 dark:border-slate-700 p-0.5 shrink-0"
                />
              )}
              <div className="min-w-0">
                <span className="font-bold text-slate-900 dark:text-white text-sm block leading-none truncate">
                  {(!isAllBranchesSelected && erpStore.getBranchProfile(effectiveHeaderBranchId)?.shopName) ||
                    (erpStore.settings.shopNameEn && erpStore.settings.shopNameEn !== 'MY ERP'
                      ? erpStore.settings.shopNameEn
                      : 'MY ERP SHOP')}
                </span>
                <span className="text-[10px] text-cyan-600 dark:text-cyan-400 font-normal block truncate mt-0.5">
                  {currentUser.name} ({translateRole(currentUser.role)})
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label={t('Close sidebar menu')}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Mobile Active Branch Workspace & Quick Controls (Placed right below MY ERP Menu header and above 1. Dashboard) */}
          <div className="lg:hidden shrink-0 px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-cyan-50/50 dark:bg-slate-950/60 space-y-2 text-xs">
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-wider text-cyan-700 dark:text-cyan-400 flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5" />
                {t('ACTIVE BRANCH WORKSPACE')}
              </label>
              <select
                value={effectiveHeaderBranchId}
                disabled={!isAdmin}
                onChange={(e) => handleQuickBranchSelect(e.target.value)}
                aria-label={t('Active Branch Workspace')}
                className="w-full bg-white dark:bg-slate-900 border border-cyan-300 dark:border-cyan-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white disabled:opacity-90 disabled:cursor-default"
              >
                {isAdmin && (
                  <option value="ALL">{tr.allBranches}</option>
                )}
                {headerSelectableBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.shopName?.trim() && b.shopName.trim().toLowerCase() !== b.name.trim().toLowerCase()
                      ? `${b.shopName.trim()} — ${b.name}`
                      : b.name} ({b.branchCode})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-2 py-1.5 flex-1 min-w-0">
                <Languages className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                <select
                  value={activeUiLang}
                  onChange={(e) => {
                    const nextLang = e.target.value as Language;
                    setGlobalLanguage(nextLang, currentUser.id);
                    const updated = erpStore.employees.find((emp) => emp.id === currentUser.id);
                    if (updated) setCurrentUser({ ...updated });
                  }}
                  aria-label={t('Mobile Interface Language')}
                  className="bg-transparent text-slate-900 dark:text-white font-bold focus:outline-none text-[11px] w-full"
                >
                  {UI_LANGUAGES_ORDERED.map((lang) => (
                    <option key={lang.id} value={lang.id} className="bg-white dark:bg-slate-900">
                      {lang.nativeLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-0.5 text-[11px] font-mono font-bold shrink-0 ltr-keep">
                {(['QAR', 'NPR', 'INR'] as CurrencyCode[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={!isAdmin || isSupervisor}
                    onClick={() => handleCurrencyChange(c)}
                    className={`px-2 py-1 rounded-lg transition ${
                      erpStore.settings.currency === c
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 disabled:opacity-50'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <CostVisibilityToggleButton className="w-full py-2 rounded-xl" />
              <TotalSaleProfitToggleButton className="w-full py-2 rounded-xl" />
            </div>

            {isAdmin && !isSupervisor && isSuper && (
              <div className="grid grid-cols-1 gap-2">
                {(() => {
                  const cloudActive = erpStore.isAdminCloudActive() || Boolean(erpStore.firebaseUser?.email);
                  return (
                    <button
                      type="button"
                      disabled={cloudConnecting}
                      onClick={async () => {
                        if (cloudActive) {
                          setSettingsInitialSection('backup_restore');
                          handleNavigate('settings');
                          return;
                        }
                        setCloudConnecting(true);
                        try {
                          await erpStore.signInCloudWithGoogle(currentUser.role, currentUser.name);
                        } catch (err: any) {
                          if (!isPopupBlockedError(err)) {
                            setAccessBanner(err?.message || t('Google Cloud sign-in cancelled or failed.'));
                          }
                        } finally {
                          setCloudConnecting(false);
                        }
                      }}
                      className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-[11px] font-bold transition ${
                        cloudActive
                          ? erpStore.lastBackupError
                            ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300'
                            : 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-50 dark:bg-amber-950/70 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {cloudActive ? <Cloud className="w-3.5 h-3.5 shrink-0" /> : <CloudOff className="w-3.5 h-3.5 shrink-0" />}
                      <span className="truncate">
                        {cloudConnecting ? t('Connecting...') : cloudActive ? t('Cloud Ready') : t('Connect Cloud')}
                      </span>
                    </button>
                  );
                })()}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <OfflineIndicator />
              <PWAInstallButton />
            </div>
          </div>

          {/* Navigation Menu List (1. Dashboard directly below workspace controls, scrolling cleanly inside drawer) */}
          <div
            ref={sidebarNavRef}
            onScroll={(e) => {
              savedSidebarScrollTopRef.current = e.currentTarget.scrollTop;
            }}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
              const container = sidebarNavRef.current;
              if (!container) return;
              const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button[data-sidebar-module]'));
              if (buttons.length === 0) return;
              const activeIdx = buttons.indexOf(document.activeElement as HTMLButtonElement);
              let nextIdx = activeIdx;
              if (e.key === 'ArrowDown') nextIdx = activeIdx < 0 ? 0 : Math.min(buttons.length - 1, activeIdx + 1);
              else if (e.key === 'ArrowUp') nextIdx = activeIdx <= 0 ? 0 : activeIdx - 1;
              else if (e.key === 'Home') nextIdx = 0;
              else if (e.key === 'End') nextIdx = buttons.length - 1;
              if (nextIdx >= 0 && buttons[nextIdx]) {
                e.preventDefault();
                buttons[nextIdx].focus();
                buttons[nextIdx].scrollIntoView({ block: 'nearest' });
                savedSidebarScrollTopRef.current = container.scrollTop;
                const mod = buttons[nextIdx].getAttribute('data-sidebar-module') as ModuleId | null;
                if (mod) lastClickedSidebarModuleRef.current = mod;
              }
            }}
            className="p-2.5 space-y-1 lg:flex-1 lg:overflow-y-auto"
          >
            {filteredVisibleMenuItems.map((item, idx) => {
              const Icon = item.icon;
              const isActive = activeModule === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  data-sidebar-module={item.id}
                  onClick={() => {
                    lastClickedSidebarModuleRef.current = item.id;
                    if (sidebarNavRef.current) {
                      savedSidebarScrollTopRef.current = sidebarNavRef.current.scrollTop;
                    }
                    handleNavigate(item.id);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold liquid-glass-nav-item focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
                    isActive
                      ? 'liquid-glass-nav-active text-white'
                      : item.highlight
                      ? 'bg-cyan-50/80 dark:bg-cyan-950/60 hover:bg-cyan-100/90 dark:hover:bg-cyan-900/75 text-cyan-700 dark:text-cyan-300 border border-cyan-300/80 dark:border-cyan-500/40 font-bold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white/75 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : item.highlight ? 'text-cyan-600 dark:text-cyan-400' : 'text-slate-500 dark:text-slate-400'}`} />
                    <span className="truncate">{`${idx + 1}. ${item.label}`}</span>
                  </div>
                  {item.alwaysOn && (
                    <span className="text-[9px] bg-emerald-100/90 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-400 px-1.5 py-0.5 rounded font-mono font-bold ltr-keep">
                      ON
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="shrink-0 p-2.5 border-t border-slate-200/80 dark:border-slate-700/60 bg-white/40 dark:bg-slate-950/40 text-[10.5px] text-slate-500 dark:text-slate-400 space-y-1.5">
            <button
              type="button"
              onClick={handleRequestLogout}
              className="w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-xl bg-rose-600/95 hover:bg-rose-500 text-white font-semibold text-xs shadow-sm liquid-glass-btn-press"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>{t('Exit & Backup')}</span>
            </button>
            <div className="flex items-center justify-between text-slate-800 dark:text-slate-200">
              <span>{t('By Jahagir')}</span>
              <span className="text-cyan-700 dark:text-cyan-400 font-mono text-[10px] ltr-keep">+9779800961009</span>
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-500">
              <button
                type="button"
                onClick={() => handleNavigate('about_me')}
                title={t('About Software')}
                className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300 hover:text-cyan-600 dark:hover:text-cyan-400 transition ltr-keep"
              >
                <SoftwareBrandLogo size="xs" alt="MY ERP SHOP" />
                <span>{OFFICIAL_SOFTWARE_NAME}</span>
              </button>
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                <span className="ltr-keep">{erpStore.settings.currency}</span> {t('Active')}
              </span>
            </div>
          </div>
        </aside>
        )}

        {/* MAIN VIEWPORT */}
        <main
          ref={mainScrollRef}
          onScroll={(e) => {
            if (!isFullScreenWorkspace) {
              moduleScrollPositionsRef.current[getModuleScrollKey(activeModule)] = e.currentTarget.scrollTop;
            }
          }}
          className={`flex-1 min-w-0 min-h-0 bg-transparent ${
            isStatementOfAccountModule || isPaymentVoucherModule || isRechargeRegisterModule
              ? 'flex flex-col overflow-hidden p-0'
              : lockDesktopPosViewport
              ? 'flex flex-col overflow-hidden p-1.5 sm:p-2'
              : isPurchaseScreenModule
              ? 'flex flex-col overflow-y-auto overflow-x-hidden p-1 sm:p-1.5'
              : isFullScreenWorkspace
              ? 'overflow-y-auto overflow-x-hidden p-2 sm:p-3 lg:p-4'
              : 'overflow-y-auto overflow-x-hidden p-3 sm:p-5 lg:p-6'
          }`}
        >
          <div
            key={isFullScreenWorkspace ? 'fullscreen-workspace' : `module-${activeModule}`}
            className={
              lockDesktopPosViewport
                ? 'w-full max-w-none flex-1 min-h-0 flex flex-col overflow-hidden'
                : isPurchaseScreenModule
                ? 'w-full max-w-none flex-1 min-h-0 flex flex-col min-w-0'
                : isFullScreenWorkspace
                ? 'w-full max-w-none space-y-3 min-w-0'
                : 'max-w-7xl mx-auto space-y-5 w-full min-w-0 liquid-page-enter'
            }
          >
            {/* 1. Dashboard */}
            {activeModule === 'dashboard' && (
              <DashboardView
                currentUser={currentUser}
                onNavigate={handleNavigate}
                onOpenBranch={(brId) => {
                  if (!isAdminRole(currentUser.role)) return;
                  erpStore.openBranchWorkspace(brId, currentUser.name, currentUser.role);
                  resetNavStackToDashboard();
                }}
                onOpenShopMoneyExcess={(brId) => {
                  if (!isAdminRole(currentUser.role)) return;
                  erpStore.openBranchWorkspace(brId, currentUser.name, currentUser.role);
                  executeNavigate('shop_money_access');
                }}
              />
            )}

            {/* 2. Sales / Billing (Unified All-in-One) & Strict Category-Isolated Shortcuts */}
            {(activeModule === 'sales_billing' || activeModule === 'invoice') && (
              <SalesBillingView key="sales-unified" currentUser={currentUser} categoryScope="all" onNavigateModule={handleNavigate} onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack({ confirmedClose: true })} />
            )}
            {activeModule === 'mobile_sales' && (
              <SalesBillingView key="sales-mobile" currentUser={currentUser} initialDepartment="mobile" categoryScope="mobile" onNavigateModule={handleNavigate} onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack({ confirmedClose: true })} />
            )}
            {activeModule === 'watch_sales' && (
              <SalesBillingView key="sales-watch" currentUser={currentUser} initialDepartment="watch" categoryScope="watch" onNavigateModule={handleNavigate} onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack({ confirmedClose: true })} />
            )}

            {/* 3. Mobile Department (Strict Mobile Only) */}
            {activeModule === 'mobile_accessories' && (
              <SalesBillingView key="dept-mobile" currentUser={currentUser} initialDepartment="mobile" categoryScope="mobile" onNavigateModule={handleNavigate} onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack({ confirmedClose: true })} />
            )}

            {/* 4. Watch Department (Strict Watch Only) */}
            {activeModule === 'watch_module' && (
              <SalesBillingView key="dept-watch" currentUser={currentUser} initialDepartment="watch" categoryScope="watch" onNavigateModule={handleNavigate} onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack({ confirmedClose: true })} />
            )}

            {/* 5. Warranty Paper Creator & Warranty RMA */}
            {(activeModule === 'mobile_service' || activeModule === 'repair_service' || activeModule === 'service_management') && (
              <RepairServiceView currentUser={currentUser} initialTab="jobs" onBack={() => handleStepBack()} />
            )}
            {activeModule === 'warranty_management' && (
              <RepairServiceView currentUser={currentUser} initialTab="warranty" onBack={() => handleStepBack()} />
            )}
            {/* 6. Separate Mobile Repairing Category & Section */}
            {activeModule === 'mobile_repairing' && (
              <MobileRepairingView
                currentUser={currentUser}
                onNavigateModule={handleNavigate}
                onOpenAddRepairingStock={() => {
                  setPendingInventoryAction({ mode: 'add_repairing' });
                  handleNavigate('inventory');
                }}
                onOpenEditRepairingStock={(itemId) => {
                  setPendingInventoryAction({ mode: 'edit_repairing', itemId });
                  handleNavigate('inventory');
                }}
                onBack={() => handleStepBack()}
              />
            )}
            {activeModule === 'no_stock_service' && (
              <NoStockServiceView currentUser={currentUser} onBack={() => handleStepBack()} />
            )}

            {/* 6. Purchase Management */}
            {(activeModule === 'purchase_management' || activeModule === 'mobile_purchase' || activeModule === 'watch_purchase') && (
              <PurchaseManagementView
                key={`purchase-${activeModule}`}
                currentUser={currentUser}
                categoryScope={
                  activeModule === 'mobile_purchase'
                    ? 'mobile'
                    : activeModule === 'watch_purchase'
                    ? 'watch'
                    : 'all'
                }
                onDirtyChange={setIsWorkspaceDirty}
                onBack={() => handleStepBack({ confirmedClose: true })}
              />
            )}

            {/* 7. Purchase Returns */}
            {activeModule === 'purchase_returns' && (
              <ReturnsView currentUser={currentUser} initialMode="purchase" onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack()} />
            )}

            {/* 8. Sales Returns */}
            {(activeModule === 'sales_returns' || activeModule === 'sales_return') && (
              <ReturnsView currentUser={currentUser} initialMode="sales" onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack()} />
            )}

            {/* 9. Inventory / Stock + Stock Checking + Branch Transfers + Barcode + Adjustments */}
            {(activeModule === 'inventory' || activeModule === 'mobile_phones' || activeModule === 'watches') && (
              <InventoryView
                currentUser={currentUser}
                initialTab={activeModule === 'mobile_phones' ? 'mobiles' : activeModule === 'watches' ? 'watches' : 'all'}
                pendingRepairingAction={pendingInventoryAction}
                onConsumedPendingAction={() => setPendingInventoryAction(null)}
                onNavigateModule={handleNavigate}
                onDirtyChange={setIsWorkspaceDirty}
                registerStepBack={(fn) => {
                  subViewStepBackRef.current = fn;
                }}
                onBack={() => handleStepBack()}
              />
            )}
            {activeModule === 'stock_checking' && (
              <StockCheckingView currentUser={currentUser} onBack={() => handleStepBack()} />
            )}
            {activeModule === 'branch_transfers' && (
              <BranchTransferView currentUser={currentUser} onBack={() => handleStepBack()} />
            )}
            {activeModule === 'barcode_mgmt' && (
              <BarcodeManagerView currentUser={currentUser} onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack()} />
            )}
            {activeModule === 'stock_adjustments' && (
              <StockAdjustmentsView currentUser={currentUser} onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack()} />
            )}

            {/* 10. Customers */}
            {activeModule === 'customers' && (
              <PartiesView mode="customers" currentUser={currentUser} onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack()} />
            )}

            {/* Statement of Account - Complete List (Strict Branch-Isolated Ledger) */}
            {activeModule === 'party_statement' && (
              <StatementOfAccountView
                currentUser={currentUser}
                onBack={() => handleStepBack()}
                onNavigate={handleNavigate}
              />
            )}

            {/* 11. Suppliers */}
            {activeModule === 'suppliers' && (
              <PartiesView mode="suppliers" currentUser={currentUser} onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack()} />
            )}

            {/* 12. Customer Dues Collection */}
            {activeModule === 'customer_dues' && (
              <PartiesView mode="customer_dues" currentUser={currentUser} onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack()} />
            )}

            {/* 13. Supplier Payment Vouchers (PV) */}
            {activeModule === 'supplier_payments' && (
              <PaymentVoucherView
                currentUser={currentUser}
                onBack={() => handleStepBack()}
                onDirtyChange={setIsWorkspaceDirty}
              />
            )}

            {/* 14. Driver Cash Collection & Warranty Collection */}
            {activeModule === 'driver_collection' && (
              <DriverCollectionView currentUser={currentUser} onBack={() => handleStepBack()} />
            )}
            {activeModule === 'warranty_collection' && (
              <WarrantyCollectionView currentUser={currentUser} onBack={() => handleStepBack()} />
            )}

            {/* 15. Cash Book */}
            {activeModule === 'cashbook' && (
              <FinancialsView mode="cashbook" currentUser={currentUser} onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack()} />
            )}

            {/* 16. Daily Cash Closing (Always ON) */}
            {activeModule === 'daily_cash' && (
              <DailyCashManagementView currentUser={currentUser} onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack()} />
            )}

            {/* 16B. Recharge Management (Independent Multi-Operator Branch-Isolated Module) */}
            {activeModule === 'recharge_management' && (
              <RechargeManagementView
                currentUser={currentUser}
                onBack={() => handleStepBack({ confirmedClose: true })}
                onDirtyChange={setIsWorkspaceDirty}
                onNavigateModule={handleNavigate}
              />
            )}

            {/* 16C. Shop Money Access (Strictly Branch-Isolated Separate Ledger) */}
            {activeModule === 'shop_money_access' && (
              <ShopMoneyAccessView
                currentUser={currentUser}
                onDirtyChange={setIsWorkspaceDirty}
              />
            )}

            {/* 17. Expenses */}
            {activeModule === 'expenses' && (
              <FinancialsView mode="expenses" currentUser={currentUser} onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack()} />
            )}

            {/* 18. Employees */}
            {activeModule === 'employees' && (
              <EmployeeManagementView currentUser={currentUser} initialTab="employees" onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack()} />
            )}

            {/* 19. Salary & Advance */}
            {activeModule === 'salary_advance' && (
              <StaffHrView currentUser={currentUser} onBack={() => handleStepBack()} />
            )}

            {/* 21. Branch Management */}
            {activeModule === 'branch_management' && (
              <BranchManagementView
                currentUser={currentUser}
                onOpenBranch={(brId) => {
                  if (!isAdminRole(currentUser.role)) return;
                  erpStore.openBranchWorkspace(brId, currentUser.name, currentUser.role);
                  resetNavStackToDashboard();
                }}
                onOpenBranchReports={(brId) => {
                  if (!isAdminRole(currentUser.role)) return;
                  erpStore.openBranchWorkspace(brId, currentUser.name, currentUser.role);
                  executeNavigate('reports');
                }}
                onOpenShopMoneyExcess={(brId) => {
                  if (!isAdminRole(currentUser.role)) return;
                  erpStore.openBranchWorkspace(brId, currentUser.name, currentUser.role);
                  executeNavigate('shop_money_access');
                }}
                onOpenTransfersConsole={() => executeNavigate('branch_transfers')}
                onBack={() => handleStepBack()}
              />
            )}

            {/* 22. Reports */}
            {activeModule === 'reports' && (
              <ReportsView currentUser={currentUser} initialDepartment="mobile" onBack={() => handleStepBack()} />
            )}
            {activeModule === 'sales_reports' && (
              <ReportsView currentUser={currentUser} initialReportKey="sales_summary" onBack={() => handleStepBack()} />
            )}
            {activeModule === 'profit_reports' && (
              <ReportsView currentUser={currentUser} initialDepartment="overall" initialReportKey="profit_summary" onBack={() => handleStepBack()} />
            )}
            {activeModule === 'item_profiles' && (
              <ReportsView currentUser={currentUser} initialReportKey="item_wise_profit" onBack={() => handleStepBack()} />
            )}

            {/* 23. Stock History */}
            {activeModule === 'stock_history' && (
              <StockHistoryView currentUser={currentUser} onBack={() => handleStepBack()} />
            )}

            {/* 24. Role & Permission Management */}
            {activeModule === 'role_management' && (
              <EmployeeManagementView currentUser={currentUser} initialTab="roles" onDirtyChange={setIsWorkspaceDirty} onBack={() => handleStepBack()} />
            )}

            {/* 26. Company & Currency Settings */}
            {activeModule === 'settings' && (
              <SettingsView
                currentUser={currentUser}
                initialSection={settingsInitialSection}
                onDirtyChange={setIsWorkspaceDirty}
                registerStepBack={(fn) => {
                  subViewStepBackRef.current = fn;
                }}
                onSectionPush={(sec) => {
                  if (typeof window !== 'undefined') {
                    window.history.pushState(
                      {
                        erpNav: true,
                        module: 'settings',
                        settingsSection: sec,
                        branchWorkspace: erpStore.openedBranchId || undefined,
                      },
                      ''
                    );
                  }
                }}
                onBack={() => handleStepBack()}
                onUserUpdate={(u) => {
                  if (u.preferences?.themeMode) {
                    setGuestThemeMode(u.preferences.themeMode);
                    persistLocalThemeMode(u.preferences.themeMode);
                    applyDocumentTheme(u.preferences.themeMode);
                  }
                  setCurrentUser({ ...u, preferences: u.preferences ? { ...u.preferences } : undefined });
                }}
                onNavigateModule={handleNavigate}
              />
            )}

            {/* 27. Audit Logs */}
            {activeModule === 'audit_logs' && (
              <AuditLogsView currentUser={currentUser} initialTab="audit" onBack={() => handleStepBack()} />
            )}

            {/* 28. Backup & Restore */}
            {activeModule === 'backup_restore' && (
              <AuditLogsView currentUser={currentUser} initialTab="backup" onBack={() => handleStepBack()} />
            )}

            {/* 29. About & Owner Info */}
            {activeModule === 'about_me' && (
              <AboutMeView currentUser={currentUser} onBack={() => handleStepBack()} />
            )}
          </div>
        </main>
      </div>

      {/* Non-Blocking Real-Time Toast Overlay & Bottom Save Status Bar */}
      <ToastContainer currentUser={currentUser} onNavigate={handleNavigate} />
      <SaveStatusBar
        onRetrySync={async () => {
          await erpStore.retryCloudConnectionAndSync();
        }}
      />

      {/* Safe Exit & Backup Confirmation Modal */}
      {logoutModalOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/65 liquid-glass-backdrop p-4 no-print">
          <div className="liquid-glass-modal border border-slate-300/80 dark:border-slate-700/70 rounded-2xl max-w-md w-full p-6 space-y-4 text-xs">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-100 dark:bg-cyan-950 text-cyan-700 dark:text-cyan-300 flex items-center justify-center shrink-0">
                <BackupIcon className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {t('Exit & Backup Confirmation')}
                </h3>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t('Are you sure you want to exit MY ERP SHOP? Back up your latest business data to your local PC folder and Firebase Cloud before closing.')}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Folder className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  {t('Local Backup Folder')}
                </div>
                <div className="font-mono font-bold text-slate-900 dark:text-white truncate mt-0.5 ltr-keep">
                  {exitLocalFolder?.hasHandle && exitLocalFolder.folderName
                    ? exitLocalFolder.folderName
                    : t('Automatic PC Download (No folder chosen)')}
                </div>
              </div>
              {exitLocalFolder?.supported && (
                <button
                  type="button"
                  disabled={logoutBusy}
                  onClick={handleSelectFolderInExitModal}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold shrink-0"
                >
                  {exitLocalFolder.hasHandle ? t('Change') : t('Select Folder')}
                </button>
              )}
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-[10px] uppercase font-black tracking-wider text-slate-500 dark:text-slate-400">
                {t('Strict Dual Auto-Backup Before Exit')}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  {localBackupState === 'saving' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-600 dark:text-cyan-400" />
                  ) : localBackupState === 'done' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : localBackupState === 'error' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  ) : (
                    <Folder className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  {t('1. Local JSON & IndexedDB Backup')}
                </span>
                <span
                  className={`text-[10px] font-black uppercase ${
                    localBackupState === 'done'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : localBackupState === 'error'
                      ? 'text-rose-600 dark:text-rose-400'
                      : localBackupState === 'saving'
                      ? 'text-cyan-600 dark:text-cyan-400'
                      : 'text-slate-400'
                  }`}
                >
                  {localBackupState === 'done'
                    ? t('Completed')
                    : localBackupState === 'saving'
                    ? t('Saving...')
                    : localBackupState === 'error'
                    ? t('Retry Needed')
                    : t('Required')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  {cloudBackupState === 'saving' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-600 dark:text-cyan-400" />
                  ) : cloudBackupState === 'done' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : cloudBackupState === 'queued' ? (
                    <CloudOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  ) : cloudBackupState === 'error' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  ) : (
                    <Cloud className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  {t('2. Online Firestore Cloud Backup')}
                </span>
                <span
                  className={`text-[10px] font-black uppercase ${
                    cloudBackupState === 'done'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : cloudBackupState === 'queued'
                      ? 'text-amber-600 dark:text-amber-400'
                      : cloudBackupState === 'error'
                      ? 'text-rose-600 dark:text-rose-400'
                      : cloudBackupState === 'saving'
                      ? 'text-cyan-600 dark:text-cyan-400'
                      : 'text-slate-400'
                  }`}
                >
                  {cloudBackupState === 'done'
                    ? t('Completed')
                    : cloudBackupState === 'queued'
                    ? t('Queued Offline')
                    : cloudBackupState === 'saving'
                    ? t('Syncing...')
                    : cloudBackupState === 'error'
                    ? t('Retry Needed')
                    : erpStore.isOnline
                    ? t('Required')
                    : t('Offline Queue')}
                </span>
              </div>
            </div>

            {logoutBusy && (
              <div className="p-3.5 rounded-xl bg-cyan-50 dark:bg-cyan-950/70 border border-cyan-300 dark:border-cyan-700 text-cyan-900 dark:text-cyan-100 space-y-1.5">
                <div className="flex items-center gap-2 font-black text-xs">
                  <Loader2 className="w-4 h-4 animate-spin text-cyan-600 dark:text-cyan-400 shrink-0" />
                  <span>{t('Saving Local & Firestore Backup Before Exit… Please Wait')}</span>
                </div>
                {logoutStageMessage && (
                  <div className="text-[11px] font-semibold text-cyan-700 dark:text-cyan-300 ps-6">
                    {t(logoutStageMessage)}
                  </div>
                )}
              </div>
            )}

            {logoutNotice && !logoutBusy && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 font-semibold">
                {logoutNotice}
              </div>
            )}

            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={logoutBusy}
                onClick={handleBackupAndLogout}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-70 text-white font-black shadow transition flex items-center justify-center gap-2"
              >
                {logoutBusy ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <BackupIcon className="w-4 h-4 shrink-0" />}
                <span>
                  {logoutBusy
                    ? t('Saving Local & Firestore Backup Before Exit… Please Wait')
                    : cloudBackupState === 'error' || localBackupState === 'error'
                    ? t('Retry Dual Backup & Exit')
                    : t('YES – Run Dual Backup & Exit')}
                </span>
              </button>
              {logoutFallbackReady && !logoutBusy && (
                <button
                  type="button"
                  onClick={executeLogoutDirect}
                  className="w-full py-2 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold transition"
                >
                  {t('Exit Now (Local JSON Saved & Cloud Queued Offline)')}
                </button>
              )}
              <button
                type="button"
                disabled={logoutBusy}
                onClick={() => {
                  if (logoutBusy) return;
                  setLogoutModalOpen(false);
                  setLogoutNotice(null);
                  setLogoutFallbackReady(false);
                }}
                className="w-full py-2 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-800 dark:text-slate-200 font-bold transition"
              >
                {t('CANCEL – Stay in MY ERP SHOP')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Barcode / IMEI Scanner */}
      <BarcodeScannerModal
        isOpen={isGlobalScannerOpen}
        onClose={() => setIsGlobalScannerOpen(false)}
        onItemDetected={(detected) => {
          if (detected.type === 'mobile' || detected.type === 'watch') {
            executeNavigate('inventory');
          } else {
            executeNavigate('mobile_service');
          }
        }}
      />

      {/* Protected Branch Exit Confirmation Modal */}
      {branchExitConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 dark:bg-black/75 liquid-glass-backdrop p-4">
          <div className="liquid-glass-modal border border-slate-300/80 dark:border-slate-700/70 rounded-2xl max-w-md w-full p-6 space-y-4 text-xs">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {branchExitConfirm.targetAction === 'switch_branch'
                    ? t('Leave Current Branch Workspace?')
                    : t('Return to Admin Dashboard?')}
                </h3>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t('Are you sure you want to leave this branch and return to Admin Dashboard?')}
                </p>
              </div>
            </div>

            {isWorkspaceDirty && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-400 dark:border-amber-600 text-amber-900 dark:text-amber-200 font-semibold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  {t('Unsaved work detected on this screen. Returning now will discard unsaved entries unless you save first.')}
                </span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setBranchExitConfirm(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold"
              >
                {t('Cancel')}
              </button>
              <button
                type="button"
                onClick={confirmBranchExit}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-black shadow"
              >
                {t('Yes, Go Back')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Protected Navigation Exit Confirmation Modal (Unified "Do you want to cancel?" Yes / No) */}
      <CancelConfirmDialog
        isOpen={Boolean(pendingNavConfirm)}
        onCancelNo={() => setPendingNavConfirm(null)}
        onConfirmYes={() => {
          const target = pendingNavConfirm;
          setPendingNavConfirm(null);
          if (!target) return;
          if (target.isStepBack) {
            performStepBackNow();
          } else if (target.moduleId) {
            executeNavigate(target.moduleId, target.recordId, { settingsSection: target.settingsSection });
          }
        }}
      />
    </div>
    </CancelGuardProvider>
    </CostVisibilityProvider>
  );
}
