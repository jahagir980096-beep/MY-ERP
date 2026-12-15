import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  UserCheck,
  Eye,
  EyeOff,
  Lock,
  GitBranch,
  KeyRound,
  AlertTriangle,
  Sun,
  Moon,
  ArrowRight,
  ChevronLeft,
  Building2,
  Shield,
  CheckCircle2,
  Truck,
  Languages,
} from 'lucide-react';
import { EmployeeUser, Language, ThemeMode } from '../types/erp';
import { erpStore } from '../services/erpStore';
import { checkLoginLockout } from '../services/security';
import { useLanguage } from '../i18n/LanguageContext';
import {
  redirectResultReady,
  ensureCloudSession,
  isEmbeddedIframe,
  isPopupBlockedError,
} from '../firebase';
import { CloudLoadDiagnosticBanner } from './CloudLoadDiagnosticBanner';
import { SoftwareBrandLogo, OFFICIAL_SOFTWARE_NAME, OFFICIAL_SOFTWARE_AUTHOR } from './SoftwareBrandLogo';

interface LoginScreenProps {
  onAuthenticated: (
    user: EmployeeUser,
    loginFlow: 'admin' | 'staff' | 'supervisor' | 'driver',
    branchId: string,
    rememberMe?: boolean
  ) => void;
  themeMode: ThemeMode;
  onToggleTheme: (next: ThemeMode) => void;
  sessionNotice?: string | null;
}

type LoginFlow = 'select' | 'admin' | 'staff' | 'supervisor' | 'driver';

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onAuthenticated,
  themeMode,
  onToggleTheme,
  sessionNotice,
}) => {
  const { language, setLanguage, t, dir, isRtl, supportedLanguages } = useLanguage();
  const [flow, setFlow] = useState<LoginFlow>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('portal') === 'driver' || window.location.hash === '#driver') {
        return 'driver';
      }
    }
    return 'select';
  });

  // Admin Login State (Password-Only)
  const [adminUser, setAdminUser] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);

  // Subscribe to live Firestore branch list so newly created branches appear immediately without reload
  const [, setStoreTick] = useState(0);
  useEffect(() => erpStore.subscribe(() => setStoreTick((n) => n + 1)), []);

  // Staff Login State (Branch Step -> Staff Step) — exclude deactivated & archived branches
  const activeBranches = erpStore.branches.filter(
    (b) => b.isActive !== false && b.status !== 'inactive' && !b.isDeleted
  );
  const [selectedBranchId, setSelectedBranchId] = useState(activeBranches[0]?.id || '');
  useEffect(() => {
    if (activeBranches.length > 0 && !activeBranches.some((b) => b.id === selectedBranchId)) {
      setSelectedBranchId(activeBranches[0].id);
    }
  }, [activeBranches.length, selectedBranchId]);
  const [branchPassword, setBranchPassword] = useState('');
  const [showBranchPass, setShowBranchPass] = useState(false);
  const [staffIdentifier, setStaffIdentifier] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [showStaffPass, setShowStaffPass] = useState(false);

  // Supervisor Login State
  const [supUser, setSupUser] = useState('');
  const [supPass, setSupPass] = useState('');
  const [showSupPass, setShowSupPass] = useState(false);

  // Driver Login State
  const [driverIdentifier, setDriverIdentifier] = useState('');
  const [driverPassword, setDriverPassword] = useState('');
  const [showDriverPass, setShowDriverPass] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);
  const [rememberMe, setRememberMe] = useState(true);

  // Forgot Password / Request Change & Super Admin Recovery Modal State
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetTab, setResetTab] = useState<'staff' | 'super_admin'>('staff');
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetReason, setResetReason] = useState('');
  const [resetDesiredPassword, setResetDesiredPassword] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);

  // Super Admin Recovery Form State
  const [saMethod, setSaMethod] = useState<'google_email' | 'recovery_code'>('google_email');
  const [saRecoveryCode, setSaRecoveryCode] = useState('');
  const [saNewPassword, setSaNewPassword] = useState('');
  const [saConfirmPassword, setSaConfirmPassword] = useState('');
  const [showResetPwd, setShowResetPwd] = useState(false);
  const [showSaRecCode, setShowSaRecCode] = useState(false);
  const [showSaNewPwd, setShowSaNewPwd] = useState(false);
  const [showSaConfirmPwd, setShowSaConfirmPwd] = useState(false);
  const [saBusy, setSaBusy] = useState(false);
  const [showEmailFallback, setShowEmailFallback] = useState(false);
  const [fbFallbackEmail, setFbFallbackEmail] = useState('');
  const [fbFallbackPassword, setFbFallbackPassword] = useState('');

  useEffect(() => {
    let mounted = true;
    void redirectResultReady.then((user) => {
      if (!mounted) return;
      setErrorMsg((prev) => (prev && isPopupBlockedError(prev) ? null : prev));
      setResetError((prev) => (prev && isPopupBlockedError(prev) ? null : prev));
      if (user && !user.isAnonymous && user.email) {
        setResetNotice((prev) => prev || `Google account verified: ${user.email}`);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const check = () => {
      const l = checkLoginLockout();
      setLockoutSeconds(l.locked ? l.remainingSeconds : 0);
    };
    check();
    const timer = setInterval(check, 1000);
    return () => clearInterval(timer);
  }, []);

  const resetInputs = (nextFlow: LoginFlow) => {
    setErrorMsg(null);
    setAdminPass('');
    setBranchPassword('');
    setStaffPassword('');
    setSupPass('');
    setDriverPassword('');
    setShowAdminPass(false);
    setShowBranchPass(false);
    setShowStaffPass(false);
    setShowSupPass(false);
    setShowDriverPass(false);
    setFlow(nextFlow);
  };

  const selectedBranch = activeBranches.find((b) => b.id === selectedBranchId) || activeBranches[0];

  const handleAdminSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const user = erpStore.authenticateAdmin(adminUser, adminPass);
      onAuthenticated(user, 'admin', erpStore.activeBranchId, rememberMe);
    } catch (err: any) {
      setErrorMsg(err.message || 'Authentication failed.');
      const l = checkLoginLockout();
      if (l.locked) setLockoutSeconds(l.remainingSeconds);
    }
  };

  const handleStaffSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!selectedBranch) {
      setErrorMsg('No active branch available.');
      return;
    }
    try {
      const user = erpStore.authenticateStaff(
        selectedBranch.id,
        branchPassword,
        staffIdentifier,
        staffPassword
      );
      onAuthenticated(user, 'staff', selectedBranch.id, rememberMe);
    } catch (err: any) {
      setErrorMsg(err.message || 'Staff authentication failed.');
      const l = checkLoginLockout();
      if (l.locked) setLockoutSeconds(l.remainingSeconds);
    }
  };

  const handleSupervisorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const user = erpStore.authenticateSupervisor(supUser, supPass);
      onAuthenticated(user, 'supervisor', erpStore.getDefaultBranchId(user.branchId), rememberMe);
    } catch (err: any) {
      setErrorMsg(err.message || 'Supervisor authentication failed.');
      const l = checkLoginLockout();
      if (l.locked) setLockoutSeconds(l.remainingSeconds);
    }
  };

  const handleDriverSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const user = erpStore.authenticateDriver(driverIdentifier, driverPassword);
      onAuthenticated(user, 'driver', erpStore.getDefaultBranchId(user.branchId), rememberMe);
    } catch (err: any) {
      setErrorMsg(err.message || 'Driver authentication failed.');
      const l = checkLoginLockout();
      if (l.locked) setLockoutSeconds(l.remainingSeconds);
    }
  };

  const handleSubmitPasswordRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);
    setResetNotice(null);
    if (!resetIdentifier.trim()) {
      setResetError('Enter your username, employee code, or email.');
      return;
    }
    setResetSubmitting(true);
    try {
      await erpStore.submitPasswordChangeRequest(
        resetIdentifier.trim(),
        resetReason.trim() || 'Requested from login screen',
        resetDesiredPassword.trim() || undefined
      );
      setResetNotice('Password reset request sent to Admin Notification Bell & Inbox.');
      setResetIdentifier('');
      setResetReason('');
      setResetDesiredPassword('');
    } catch (err: any) {
      setResetError(err?.message || 'Unable to submit password request.');
    } finally {
      setResetSubmitting(false);
    }
  };

  const handleConnectCloudFromBanner = async () => {
    setErrorMsg(null);
    const u = await erpStore.signInCloudWithGoogle(undefined, undefined, true);
    if (u?.email) {
      setResetNotice(`Google Cloud connected: ${u.email}`);
    }
  };

  const handleVerifyGoogleForRecovery = async () => {
    setResetError(null);
    setResetNotice(null);
    setSaBusy(true);
    try {
      const u = await erpStore.signInCloudWithGoogle(undefined, undefined, true);
      if (u?.email) {
        setResetNotice(`Google account verified: ${u.email}`);
      } else if (u?.uid) {
        setResetNotice('Cloud fallback session active. You may use Email & Password or Admin Recovery Code.');
      }
    } catch (err: any) {
      if (isPopupBlockedError(err)) {
        const anon = await ensureCloudSession().catch(() => null);
        if (anon) {
          setResetError(null);
          setResetNotice('Fallback cloud session active cleanly.');
        } else {
          setResetError(null);
          setShowEmailFallback(true);
        }
      } else {
        setResetError(err?.message || 'Google authentication failed or cancelled.');
        if (isEmbeddedIframe()) {
          setShowEmailFallback(true);
        }
      }
    } finally {
      setSaBusy(false);
    }
  };

  const handleEmailFallbackSignIn = async () => {
    setResetError(null);
    setResetNotice(null);
    if (!fbFallbackEmail.trim() || !fbFallbackPassword) {
      setResetError('Enter your Firebase Email and Password for fallback verification.');
      return;
    }
    setSaBusy(true);
    try {
      const u = await erpStore.signInCloudWithEmailPassword(fbFallbackEmail.trim(), fbFallbackPassword);
      setResetNotice(`Verified via Email fallback: ${u.email || u.uid}`);
      setFbFallbackPassword('');
      setShowEmailFallback(false);
    } catch (err: any) {
      if (!isPopupBlockedError(err)) {
        setResetError(err?.message || 'Email/Password sign-in failed.');
      }
    } finally {
      setSaBusy(false);
    }
  };

  const handleSuperAdminReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);
    setResetNotice(null);
    if (saNewPassword.trim().length < 4) {
      setResetError('New Super Admin password must be at least 4 characters.');
      return;
    }
    if (saNewPassword !== saConfirmPassword) {
      setResetError('New password and confirmation do not match.');
      return;
    }
    setSaBusy(true);
    try {
      await erpStore.verifyAndResetSuperAdminCredentials({
        method: saMethod,
        recoveryCodeInput: saRecoveryCode,
        newPassword: saNewPassword.trim(),
      });
      setResetNotice(
        `Super Admin password reset and synced cleanly. You may now log in.`
      );
      setSaRecoveryCode('');
      setSaNewPassword('');
      setSaConfirmPassword('');
    } catch (err: any) {
      setResetError(err?.message || 'Super Admin verification failed.');
    } finally {
      setSaBusy(false);
    }
  };

  const isDark = themeMode === 'dark' || (themeMode === 'system' && typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <div dir={dir} className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between p-4 sm:p-6 transition-colors">
      {/* Top Bar */}
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-3">
          <SoftwareBrandLogo
            size="md"
            alt="MY ERP SHOP Official Logo"
            className="shadow-lg shadow-cyan-500/20 ring-1 ring-cyan-400/40"
          />
          <div>
            <h1 className="font-bold text-base sm:text-lg tracking-tight text-slate-900 dark:text-white leading-none">
              {OFFICIAL_SOFTWARE_NAME}
            </h1>
            <p className="text-[11px] text-cyan-700 dark:text-cyan-400 mt-0.5">
              {t('Created & Developed By')}: Jahagir · <span className="font-mono ltr-keep">+9779800961009</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200">
            <Languages className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              aria-label={t('Interface Language')}
              className="bg-transparent text-slate-900 dark:text-white font-bold focus:outline-none text-xs"
            >
              {supportedLanguages.map((lang) => (
                <option key={lang.id} value={lang.id} className="bg-white dark:bg-slate-900">
                  {lang.nativeLabel}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => onToggleTheme(isDark ? 'light' : 'dark')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition"
          >
            {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-slate-700" />}
            <span>{isDark ? t('Light Mode') : t('Dark Mode')}</span>
          </button>
        </div>
      </div>

      {/* Main Login Card */}
      <div className="max-w-4xl w-full mx-auto my-auto py-8 space-y-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-xl shadow-slate-200/60 dark:shadow-black/40 space-y-6">
          <div className="text-center space-y-2 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="flex justify-center">
              <SoftwareBrandLogo
                size="lg"
                alt="MY ERP SHOP Official Logo"
                className="shadow-lg shadow-cyan-500/20 ring-2 ring-cyan-400/30"
              />
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800 text-[10.5px] font-medium text-cyan-700 dark:text-cyan-300 uppercase tracking-wider">
              <Lock className="w-3 h-3" /> {t('Protected Multi-Branch Access Gate')}
            </div>
            <div className="flex items-baseline justify-center gap-2">
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                {OFFICIAL_SOFTWARE_NAME}
              </h2>
              <span className="text-xs font-semibold text-cyan-700 dark:text-cyan-400">{OFFICIAL_SOFTWARE_AUTHOR}</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {flow === 'select'
                ? t('WHO ARE YOU? Select your authorized login portal to continue.')
                : flow === 'admin'
                ? t('Admin / Owner Authentication (Username & Password)')
                : flow === 'staff'
                ? t('Salesman / Branch Staff Authentication (Branch Gate + Individual ID)')
                : flow === 'driver'
                ? t('Isolated Driver Cash Collection Portal')
                : t('Supervisor Read-Only Audit Portal')}
            </p>
          </div>

          {lockoutSeconds > 0 && (
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-200 text-xs flex items-center gap-2.5 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{t('Security Lockout Active: Please wait {seconds} seconds before trying again.', { seconds: lockoutSeconds })}</span>
            </div>
          )}

          {sessionNotice && (
            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2.5 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{sessionNotice}</span>
            </div>
          )}

          {errorMsg && !isPopupBlockedError(errorMsg) && (
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-200 text-xs flex items-center gap-2.5 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <CloudLoadDiagnosticBanner compact onConnectCloud={handleConnectCloudFromBanner} />

          {/* STEP 0: WHO ARE YOU? */}
          {flow === 'select' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => resetInputs('admin')}
                className={`group p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-amber-500 dark:hover:border-amber-500 ${isRtl ? 'text-right' : 'text-left'} space-y-3 transition`}
              >
                <div className="w-11 h-11 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-white group-hover:text-amber-600 dark:group-hover:text-amber-400">
                    1. {t('ADMIN LOGIN')}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {t('Super Admin / Branch Admin access with Username & Password.')}
                  </p>
                </div>
                <div className="flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400 pt-1">
                  <span>{t('Enter Portal')}</span>
                  <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
                </div>
              </button>

              <button
                type="button"
                onClick={() => resetInputs('staff')}
                className={`group p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-cyan-500 dark:hover:border-cyan-500 ${isRtl ? 'text-right' : 'text-left'} space-y-3 transition`}
              >
                <div className="w-11 h-11 rounded-xl bg-cyan-100 dark:bg-cyan-950/70 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                  <GitBranch className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-white group-hover:text-cyan-600 dark:group-hover:text-cyan-400">
                    2. {t('SALESMAN / STAFF LOGIN')}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {t('Select active branch, verify Branch Password & Staff credentials.')}
                  </p>
                </div>
                <div className="flex items-center gap-1 text-[11px] font-bold text-cyan-600 dark:text-cyan-400 pt-1">
                  <span>{t('Select Branch')}</span>
                  <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
                </div>
              </button>

              <button
                type="button"
                onClick={() => resetInputs('supervisor')}
                className={`group p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 dark:hover:border-emerald-500 ${isRtl ? 'text-right' : 'text-left'} space-y-3 transition`}
              >
                <div className="w-11 h-11 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <UserCheck className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                    3. {t('SUPERVISOR LOGIN')}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {t('Compliance monitoring & physical driver cash verification.')}
                  </p>
                </div>
                <div className="flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 pt-1">
                  <span>{t('Monitor & Confirm')}</span>
                  <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
                </div>
              </button>

              <button
                type="button"
                onClick={() => resetInputs('driver')}
                className={`group p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 ${isRtl ? 'text-right' : 'text-left'} space-y-3 transition`}
              >
                <div className="w-11 h-11 rounded-xl bg-blue-100 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <Truck className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400">
                    4. {t('DRIVER PORTAL')}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {t('Assigned delivery cash pickup & Supervisor handover portal.')}
                  </p>
                </div>
                <div className="flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 pt-1">
                  <span>{t('Driver Login')}</span>
                  <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
                </div>
              </button>
            </div>
          )}

          {/* FLOW 1: ADMIN LOGIN */}
          {flow === 'admin' && (
            <form onSubmit={handleAdminSubmit} className="space-y-4 max-w-md mx-auto">
              <button
                type="button"
                onClick={() => resetInputs('select')}
                className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-cyan-600 dark:hover:text-cyan-400"
              >
                <ChevronLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} /> {t('Back to Role Selection')}
              </button>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t('Admin Username / Employee Code / Email *')}
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    autoComplete="off"
                    value={adminUser}
                    onChange={(e) => setAdminUser(e.target.value)}
                    placeholder={t('Enter username or employee ID')}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 focus:border-amber-500 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t('Admin Password *')}
                  </label>
                  <div className="relative">
                    <input
                      type={showAdminPass ? 'text' : 'password'}
                      required
                      autoComplete="off"
                      value={adminPass}
                      onChange={(e) => setAdminPass(e.target.value)}
                      placeholder={t('Enter password')}
                      className={`w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 focus:border-amber-500 rounded-xl px-3.5 py-2.5 ${isRtl ? 'pl-10' : 'pr-10'} text-slate-900 dark:text-white font-mono outline-none`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPass(!showAdminPass)}
                      className={`absolute ${isRtl ? 'left-3' : 'right-3'} top-2.5 text-slate-400 hover:text-slate-700 dark:hover:text-white`}
                      aria-label={showAdminPass ? t('Hide password') : t('Show password')}
                    >
                      {showAdminPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                <span>{t('Remember Me on this device (stay logged in for 30 days)')}</span>
              </label>

              <button
                type="submit"
                disabled={lockoutSeconds > 0}
                className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-black text-xs shadow-lg transition flex items-center justify-center gap-2"
              >
                <KeyRound className="w-4 h-4" />
                {t('Verify & Sign In as Admin')}
              </button>
            </form>
          )}

          {/* FLOW 2: SALESMAN / STAFF LOGIN */}
          {flow === 'staff' && (
            <form onSubmit={handleStaffSubmit} className="space-y-4 max-w-lg mx-auto">
              <button
                type="button"
                onClick={() => resetInputs('select')}
                className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-cyan-600 dark:hover:text-cyan-400"
              >
                <ChevronLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} /> {t('Back to Role Selection')}
              </button>

              {/* Step 1: Branch Selection & Branch Password */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-black text-cyan-600 dark:text-cyan-400 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5" /> {t('Step 1: Branch Selection & Access Gate')}
                  </span>
                  {selectedBranch && (
                    <span className="px-2 py-0.5 rounded bg-cyan-100 dark:bg-cyan-950 text-cyan-800 dark:text-cyan-300 font-mono font-bold text-[10px] ltr-keep">
                      ID: {selectedBranch.branchCode}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">{t('Working Branch *')}</label>
                    <select
                      value={selectedBranchId}
                      onChange={(e) => setSelectedBranchId(e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-semibold outline-none"
                    >
                      {activeBranches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.branchCode})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {t('Branch Access Password *')}
                    </label>
                    <div className="relative">
                      <input
                        type={showBranchPass ? 'text' : 'password'}
                        required={erpStore.settings.enforceBranchPasswordForStaff !== false}
                        autoComplete="off"
                        value={branchPassword}
                        onChange={(e) => setBranchPassword(e.target.value)}
                        placeholder={t('Enter branch password')}
                        className={`w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 ${isRtl ? 'pl-9' : 'pr-9'} text-slate-900 dark:text-white font-mono outline-none`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowBranchPass(!showBranchPass)}
                        className={`absolute ${isRtl ? 'left-2.5' : 'right-2.5'} top-2 text-slate-400 hover:text-slate-700 dark:hover:text-white`}
                      >
                        {showBranchPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Step 2: Individual Staff Account */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                <span className="font-black text-slate-800 dark:text-white uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-cyan-500" /> {t('Step 2: Individual Staff Credentials')}
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {t('Staff ID / Username *')}
                    </label>
                    <input
                      type="text"
                      required
                      autoComplete="off"
                      value={staffIdentifier}
                      onChange={(e) => setStaffIdentifier(e.target.value)}
                      placeholder={t('Enter staff ID or username')}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {t('Staff Password *')}
                    </label>
                    <div className="relative">
                      <input
                        type={showStaffPass ? 'text' : 'password'}
                        required
                        autoComplete="off"
                        value={staffPassword}
                        onChange={(e) => setStaffPassword(e.target.value)}
                        placeholder={t('Enter password')}
                        className={`w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 ${isRtl ? 'pl-9' : 'pr-9'} text-slate-900 dark:text-white font-mono outline-none`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowStaffPass(!showStaffPass)}
                        className={`absolute ${isRtl ? 'left-2.5' : 'right-2.5'} top-2 text-slate-400 hover:text-slate-700 dark:hover:text-white`}
                      >
                        {showStaffPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
                />
                <span>{t('Remember Me on this device (stay logged in for 30 days)')}</span>
              </label>

              <button
                type="submit"
                disabled={lockoutSeconds > 0}
                className="w-full py-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-black text-xs shadow-lg transition flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" />
                {t('Verify Branch & Sign In as Staff')}
              </button>
            </form>
          )}

          {/* FLOW 3: SUPERVISOR LOGIN */}
          {flow === 'supervisor' && (
            <form onSubmit={handleSupervisorSubmit} className="space-y-4 max-w-md mx-auto">
              <button
                type="button"
                onClick={() => resetInputs('select')}
                className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400"
              >
                <ChevronLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} /> {t('Back to Role Selection')}
              </button>

              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-200 font-semibold">
                {t('Supervisor accounts enforce strict Read-Only access across all screens. Editing, creating, deleting, and approvals are disabled.')}
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t('Supervisor Username / Employee Code *')}
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    autoComplete="off"
                    value={supUser}
                    onChange={(e) => setSupUser(e.target.value)}
                    placeholder={t('Enter supervisor ID or username')}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t('Password *')}
                  </label>
                  <div className="relative">
                    <input
                      type={showSupPass ? 'text' : 'password'}
                      required
                      autoComplete="off"
                      value={supPass}
                      onChange={(e) => setSupPass(e.target.value)}
                      placeholder={t('Enter password')}
                      className={`w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 ${isRtl ? 'pl-10' : 'pr-10'} text-slate-900 dark:text-white font-mono outline-none`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowSupPass(!showSupPass)}
                      className={`absolute ${isRtl ? 'left-3' : 'right-3'} top-2.5 text-slate-400 hover:text-slate-700 dark:hover:text-white`}
                    >
                      {showSupPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>{t('Remember Me on this device (stay logged in for 30 days)')}</span>
              </label>

              <button
                type="submit"
                disabled={lockoutSeconds > 0}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black text-xs shadow-lg transition flex items-center justify-center gap-2"
              >
                <UserCheck className="w-4 h-4" />
                {t('Sign In to Supervisor Monitor')}
              </button>
            </form>
          )}

          {/* FLOW 4: DRIVER PORTAL LOGIN */}
          {flow === 'driver' && (
            <form onSubmit={handleDriverSubmit} className="space-y-4 max-w-md mx-auto">
              <button
                type="button"
                onClick={() => resetInputs('select')}
                className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
              >
                <ChevronLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} /> {t('Back to Role Selection')}
              </button>

              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-[11px] text-blue-800 dark:text-blue-200 font-semibold">
                {t('Isolated Driver Portal: View assigned cash pickup bills, record collected cash, and submit challans to Supervisor.')}
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t('Driver Username / Employee Code *')}
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    autoComplete="off"
                    value={driverIdentifier}
                    onChange={(e) => setDriverIdentifier(e.target.value)}
                    placeholder={t('Enter driver username or ID')}
                    className="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t('Driver Password *')}
                  </label>
                  <div className="relative">
                    <input
                      type={showDriverPass ? 'text' : 'password'}
                      required
                      autoComplete="off"
                      value={driverPassword}
                      onChange={(e) => setDriverPassword(e.target.value)}
                      placeholder={t('Enter password')}
                      className={`w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 focus:border-blue-500 rounded-xl px-3.5 py-2.5 ${isRtl ? 'pl-10' : 'pr-10'} text-slate-900 dark:text-white font-mono outline-none`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowDriverPass(!showDriverPass)}
                      className={`absolute ${isRtl ? 'left-3' : 'right-3'} top-3 text-slate-400 hover:text-slate-700 dark:hover:text-white`}
                    >
                      {showDriverPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>{t('Remember Me on this device (stay logged in for 30 days)')}</span>
              </label>

              <button
                type="submit"
                disabled={lockoutSeconds > 0}
                className="w-full min-h-[46px] py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-black text-xs shadow-lg transition flex items-center justify-center gap-2"
              >
                <Truck className="w-4 h-4" />
                {t('Sign In to Driver Portal')}
              </button>
            </form>
          )}

          {/* Forgot Password / Request Reset & Super Admin Recovery Link */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                setResetError(null);
                setResetNotice(null);
                setResetTab(flow === 'admin' ? 'super_admin' : 'staff');
                setResetModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-600 dark:text-cyan-400 hover:underline"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {t('Forgot Password / Super Admin Recovery')}
            </button>
          </div>
        </div>
      </div>

      {/* Password Reset Request & Super Admin Recovery Modal */}
      {resetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl text-xs my-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                {t('Password Recovery & Reset')}
              </h3>
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white font-bold"
              >
                {t('Close')}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setResetError(null);
                  setResetNotice(null);
                  setResetTab('staff');
                }}
                className={`py-2 rounded-lg font-bold transition ${
                  resetTab === 'staff'
                    ? 'bg-cyan-600 text-white shadow'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t('Staff Reset Request')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setResetError(null);
                  setResetNotice(null);
                  setResetTab('super_admin');
                }}
                className={`py-2 rounded-lg font-bold transition ${
                  resetTab === 'super_admin'
                    ? 'bg-amber-600 text-white shadow'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t('Super Admin Recovery')}
              </button>
            </div>

            {resetError && !isPopupBlockedError(resetError) && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-200 font-semibold">
                {resetError}
              </div>
            )}
            {resetNotice && (
              <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-200 font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{resetNotice}</span>
              </div>
            )}

            {resetTab === 'staff' ? (
              <form onSubmit={handleSubmitPasswordRequest} className="space-y-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t('Username / Employee Code / Email *')}
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    value={resetIdentifier}
                    onChange={(e) => setResetIdentifier(e.target.value)}
                    placeholder={t('Enter username, employee code, or email')}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t('Reason / Note for Admin *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={resetReason}
                    onChange={(e) => setResetReason(e.target.value)}
                    placeholder={t('Reason for password reset request')}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t('Requested New Password (Optional)')}
                  </label>
                  <div className="relative">
                    <input
                      type={showResetPwd ? 'text' : 'password'}
                      value={resetDesiredPassword}
                      onChange={(e) => setResetDesiredPassword(e.target.value)}
                      placeholder={t('Leave blank if Admin should set it')}
                      className={`w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 ${isRtl ? 'pl-9' : 'pr-9'} text-slate-900 dark:text-white font-mono`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPwd((s) => !s)}
                      aria-label={showResetPwd ? t('Hide password') : t('Show password')}
                      className={`absolute ${isRtl ? 'left-2.5' : 'right-2.5'} top-2 text-slate-400 hover:text-slate-700 dark:hover:text-white`}
                    >
                      {showResetPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setResetModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
                  >
                    {t('Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={resetSubmitting}
                    className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-bold"
                  >
                    {resetSubmitting ? t('Sending...') : t('Send Request to Admin')}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSuperAdminReset} className="space-y-3">
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[11px]">
                  {t('Verify Super Admin ownership using your authorized Google Account OR your stored Admin Recovery Code.')}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSaMethod('google_email')}
                    className={`p-2 rounded-xl border font-bold text-[11px] ${
                      saMethod === 'google_email'
                        ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {t('Verified Google Email')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaMethod('recovery_code')}
                    className={`p-2 rounded-xl border font-bold text-[11px] ${
                      saMethod === 'recovery_code'
                        ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {t('Admin Recovery Code')}
                  </button>
                </div>

                {saMethod === 'google_email' ? (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      {t('Signed-in Google Account')}:{' '}
                      <strong className="font-mono text-slate-900 dark:text-white ltr-keep">
                        {erpStore.firebaseUser?.email || t('Not signed in')}
                      </strong>
                    </div>
                    <button
                      type="button"
                      disabled={saBusy}
                      onClick={handleVerifyGoogleForRecovery}
                      className="w-full py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:opacity-90 text-white font-bold"
                    >
                      {saBusy ? t('Verifying Google Account...') : erpStore.firebaseUser ? t('Switch / Re-verify Google Account') : t('Sign in with Owner Google Account')}
                    </button>
                    {(isEmbeddedIframe() || showEmailFallback) && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                            {t('Embedded Frame Email/Password Fallback')}
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowEmailFallback((v) => !v)}
                            className="text-[10px] font-bold text-cyan-600 dark:text-cyan-400 underline"
                          >
                            {showEmailFallback ? t('Hide') : t('Use Email/Password')}
                          </button>
                        </div>
                        {showEmailFallback && (
                          <div className="space-y-1.5">
                            <input
                              type="email"
                              value={fbFallbackEmail}
                              onChange={(e) => setFbFallbackEmail(e.target.value)}
                              placeholder={t('Firebase Email')}
                              className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-white"
                            />
                            <input
                              type="password"
                              value={fbFallbackPassword}
                              onChange={(e) => setFbFallbackPassword(e.target.value)}
                              placeholder={t('Firebase Password')}
                              className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-900 dark:text-white"
                            />
                            <button
                              type="button"
                              disabled={saBusy}
                              onClick={handleEmailFallbackSignIn}
                              className="w-full py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold"
                            >
                              {saBusy ? t('Signing in...') : t('Sign in with Email & Password')}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {t('Admin Recovery Code *')}
                    </label>
                    <div className="relative">
                      <input
                        type={showSaRecCode ? 'text' : 'password'}
                        required
                        autoComplete="off"
                        value={saRecoveryCode}
                        onChange={(e) => setSaRecoveryCode(e.target.value)}
                        placeholder={t('Enter configured recovery code')}
                        className={`w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 ${isRtl ? 'pl-9' : 'pr-9'} text-slate-900 dark:text-white font-mono`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowSaRecCode((s) => !s)}
                        aria-label={showSaRecCode ? t('Hide recovery code') : t('Show recovery code')}
                        className={`absolute ${isRtl ? 'left-2.5' : 'right-2.5'} top-2 text-slate-400 hover:text-slate-700 dark:hover:text-white`}
                      >
                        {showSaRecCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t('New Super Admin Password *')}
                  </label>
                  <div className="relative">
                    <input
                      type={showSaNewPwd ? 'text' : 'password'}
                      required
                      minLength={4}
                      autoComplete="off"
                      value={saNewPassword}
                      onChange={(e) => setSaNewPassword(e.target.value)}
                      placeholder={t('Minimum 4 characters')}
                      className={`w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 ${isRtl ? 'pl-9' : 'pr-9'} text-slate-900 dark:text-white font-mono`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowSaNewPwd((s) => !s)}
                      aria-label={showSaNewPwd ? t('Hide password') : t('Show password')}
                      className={`absolute ${isRtl ? 'left-2.5' : 'right-2.5'} top-2 text-slate-400 hover:text-slate-700 dark:hover:text-white`}
                    >
                      {showSaNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t('Confirm New Password *')}
                  </label>
                  <div className="relative">
                    <input
                      type={showSaConfirmPwd ? 'text' : 'password'}
                      required
                      minLength={4}
                      autoComplete="off"
                      value={saConfirmPassword}
                      onChange={(e) => setSaConfirmPassword(e.target.value)}
                      placeholder={t('Repeat new password')}
                      className={`w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 ${isRtl ? 'pl-9' : 'pr-9'} text-slate-900 dark:text-white font-mono`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowSaConfirmPwd((s) => !s)}
                      aria-label={showSaConfirmPwd ? t('Hide password') : t('Show password')}
                      className={`absolute ${isRtl ? 'left-2.5' : 'right-2.5'} top-2 text-slate-400 hover:text-slate-700 dark:hover:text-white`}
                    >
                      {showSaConfirmPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setResetModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
                  >
                    {t('Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={saBusy}
                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-black"
                  >
                    {saBusy ? t('Resetting...') : t('Reset Super Admin Credentials')}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="max-w-5xl w-full mx-auto text-center text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5">
          <SoftwareBrandLogo size="xs" alt="MY ERP SHOP" />
          <span>{OFFICIAL_SOFTWARE_NAME} · {t('Created & Developed By')}: Jahagir (<span className="font-mono ltr-keep">+9779800961009</span>)</span>
        </span>
        <span>{t('Encrypted Session & Role-Based Security')}</span>
      </div>
    </div>
  );
};
