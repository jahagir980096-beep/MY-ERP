import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCircle2, ExternalLink, X } from 'lucide-react';
import { EmployeeUser, ModuleId, StaffNotification } from '../types/erp';
import { isSuperAdmin, isAdminRole } from '../services/security';
import { erpStore } from '../services/erpStore';
import { useLanguage } from '../i18n/LanguageContext';

interface ToastItem {
  id: string;
  kind: 'saved' | 'alert';
  title: string;
  message?: string;
  targetModule?: ModuleId;
  targetRecordId?: string;
  createdAt: number;
}

interface ToastContainerProps {
  currentUser: EmployeeUser | null;
  onNavigate?: (moduleId: ModuleId) => void;
  hasMobileBottomBar?: boolean;
}

function isNotificationRelevant(n: StaffNotification, user: EmployeeUser | null): boolean {
  if (!user) return false;
  if (isSuperAdmin(user.role)) return true;
  if (isAdminRole(user.role)) {
    const explicitlyTargetedUser = Boolean(n.targetUserIds?.includes(user.id) || n.userId === user.id);
    if (
      !explicitlyTargetedUser &&
      n.targetRoles?.length &&
      !n.targetRoles.includes(user.role) &&
      !n.targetRoles.includes('branch_admin')
    ) {
      return false;
    }
    if (explicitlyTargetedUser) return true;
    const authBranches = (user.authorizedBranchIds || [])
      .filter((b) => Boolean(b && b !== 'ALL'))
      .map((b) => erpStore.resolveCanonicalBranchId(b));
    if (user.branchId && user.branchId !== 'ALL') {
      const home = erpStore.resolveCanonicalBranchId(user.branchId);
      if (!authBranches.includes(home)) authBranches.push(home);
    }
    if (authBranches.length === 0 || user.branchId === 'ALL' || user.authorizedBranchIds?.includes('ALL')) {
      return true;
    }
    const allowedSet = new Set(authBranches);
    if (!n.branchId || n.branchId === 'ALL') {
      return Boolean(
        n.targetBranchIds?.some((b) => b === 'ALL' || allowedSet.has(erpStore.resolveCanonicalBranchId(b)))
      );
    }
    if (allowedSet.has(erpStore.resolveCanonicalBranchId(n.branchId))) return true;
    if (n.targetBranchIds?.some((b) => b === 'ALL' || allowedSet.has(erpStore.resolveCanonicalBranchId(b)))) return true;
    return false;
  }
  const lockedBranch = erpStore.getLockedBranchIdForUser(user);
  if (!lockedBranch) return false;
  const canonicalNotifBranch = n.branchId && n.branchId !== 'ALL' ? erpStore.resolveCanonicalBranchId(n.branchId) : '';
  const canonicalTargets = (n.targetBranchIds || [])
    .filter((b) => b && b !== 'ALL')
    .map((b) => erpStore.resolveCanonicalBranchId(b));
  // Hard block notifications explicitly scoped to another branch
  if (canonicalNotifBranch && canonicalNotifBranch !== lockedBranch) {
    if (!canonicalTargets.includes(lockedBranch)) return false;
  }
  if (canonicalTargets.length > 0 && !canonicalTargets.includes(lockedBranch)) return false;

  if (n.targetUserIds?.length && n.targetUserIds.includes(user.id)) return true;
  if (n.userId && n.userId === user.id) return true;
  if (n.targetRoles?.length && n.targetRoles.includes(user.role)) {
    if (!canonicalTargets.length && !canonicalNotifBranch) return true;
    return canonicalTargets.includes(lockedBranch) || canonicalNotifBranch === lockedBranch;
  }
  if (canonicalTargets.includes(lockedBranch)) {
    return user.role !== 'driver';
  }
  if (canonicalNotifBranch === lockedBranch && user.role === 'supervisor') return true;
  return false;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({
  currentUser,
  onNavigate,
  hasMobileBottomBar = false,
}) => {
  const { t, isRtl } = useLanguage();
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((item: Omit<ToastItem, 'id' | 'createdAt'>, durationMs = 3400) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ ...item, id, createdAt: Date.now() }, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, durationMs);
  }, []);

  useEffect(() => {
    const handleRealtimeNotif = (evt: Event) => {
      const n = (evt as CustomEvent<StaffNotification>).detail;
      if (!n || !isNotificationRelevant(n, currentUser)) return;
      pushToast(
        {
          kind: 'alert',
          title: n.activityName || n.title || 'New ERP Notification',
          message: n.message,
          targetModule: n.targetModule,
          targetRecordId: n.targetRecordId || n.relatedRequestId,
        },
        4500
      );
    };

    window.addEventListener('erp:realtime-notif', handleRealtimeNotif);
    return () => {
      window.removeEventListener('erp:realtime-notif', handleRealtimeNotif);
    };
  }, [currentUser, pushToast]);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className={`fixed ${
        hasMobileBottomBar ? 'bottom-20 sm:bottom-auto sm:top-16' : 'bottom-4 sm:bottom-auto sm:top-16'
      } ${isRtl ? 'left-2 sm:left-4' : 'right-2 sm:right-4'} z-[90] flex flex-col gap-2 w-[calc(100vw-1rem)] max-w-[320px] sm:max-w-[360px] pointer-events-none`}
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border shadow-lg backdrop-blur-md transition-all ${
            toast.kind === 'saved'
              ? 'bg-emerald-950/92 dark:bg-emerald-950/95 border-emerald-500/50 text-emerald-50'
              : 'bg-slate-900/94 dark:bg-slate-900/95 border-cyan-500/50 text-slate-50'
          }`}
        >
          {toast.kind === 'saved' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <Bell className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          )}
          <div className="flex-1 min-w-0">
            <div className="text-xs font-black leading-tight break-words">{t(toast.title)}</div>
            {toast.message && (
              <p className="text-[11px] text-slate-300 mt-0.5 leading-snug line-clamp-2 break-words">
                {toast.message}
              </p>
            )}
            {toast.targetModule &&
              onNavigate &&
              (isAdminRole(currentUser?.role || 'salesman') ||
                !['settings', 'employees', 'branch_management'].includes(toast.targetModule)) && (
                <button
                  type="button"
                  onClick={() => {
                    erpStore.setPendingDeepLink(toast.targetModule!, toast.targetRecordId);
                    onNavigate(toast.targetModule!);
                    dismiss(toast.id);
                  }}
                  className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-cyan-300 hover:text-cyan-200"
                >
                  <ExternalLink className="w-3 h-3" /> {t('Open Module')}
                </button>
              )}
          </div>
          <button
            type="button"
            onClick={() => dismiss(toast.id)}
            aria-label={t('Close notification')}
            className="p-0.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
