import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Power, RotateCcw, Loader2 } from 'lucide-react';
import { erpStore } from '../services/erpStore';
import { saveSilentLocalAutoBackup } from '../services/localFolderBackup';
import { useLanguage } from '../i18n/LanguageContext';

type Action = 'shutdown' | 'restart';

const bounded = (p: Promise<unknown>, ms: number) =>
  Promise.race([p.catch(() => undefined), new Promise((r) => setTimeout(r, ms))]);

interface PowerControlsProps {
  compact?: boolean;
}

/** PC Power controls: save data, verify fresh local backup, then ask Windows to shut down or restart (Windows Desktop EXE). */
export const PowerControls: React.FC<PowerControlsProps> = ({ compact = false }) => {
  const { t } = useLanguage();
  const [confirm, setConfirm] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const bridge = (window as any).myErpDesktop;
  const isDesktopPowerReady = Boolean(bridge?.power?.run);

  const run = async (action: Action) => {
    setBusy(true);
    setMessage('');
    try {
      await bounded(erpStore.flushAuditLogBatch(), 3000);
      await bounded(erpStore.flushOfflineSnapshotNow('exit'), 5000);
      if (erpStore.isOnline) await bounded(erpStore.flushOfflineQueue(), 12000);
      const startedAt = Date.now();
      await saveSilentLocalAutoBackup(erpStore.exportFullDatabase());
      // Windows is only touched if the main process finds this fresh backup on disk
      const res = await bridge.power.run(action, startedAt);
      if (!res?.ok) throw new Error(res?.error || 'Windows did not accept the request.');
      setMessage(t('Backup saved. Windows is closing…'));
    } catch (err) {
      setMessage(`${t('Not done')}: ${err instanceof Error ? err.message : 'backup failed'}`);
      setBusy(false);
    }
  };

  const onClick = (action: Action) => {
    if (!isDesktopPowerReady) {
      setMessage(t('Shutdown and Restart work only in the Windows EXE app.'));
    } else if (confirm !== action) {
      setConfirm(action);
      setMessage(t('Click again to confirm.'));
    } else {
      setConfirm(null);
      void run(action);
    }
  };

  const base = `flex-1 flex items-center justify-center gap-1.5 ${
    compact ? 'py-1.5 px-2 text-[11px]' : 'py-2.5 px-3 text-xs'
  } rounded-xl text-white font-extrabold tracking-wide shadow-sm active:scale-[0.98] disabled:opacity-60 transition`;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
        <span className="flex items-center gap-1.5">
          <Power className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
          {t('PC Power')}
        </span>
        <span className="text-[10px] font-mono font-semibold text-slate-500 dark:text-slate-400 ltr-keep">
          {isDesktopPowerReady ? 'EXE Ready' : 'Windows EXE'}
        </span>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => onClick('shutdown')}
          className={`${base} bg-rose-600 hover:bg-rose-500`}
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Power className="w-4 h-4" />}
          {confirm === 'shutdown' ? t('Confirm?') : t('Shutdown')}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onClick('restart')}
          className={`${base} bg-amber-600 hover:bg-amber-500`}
        >
          <RotateCcw className="w-4 h-4" />
          {confirm === 'restart' ? t('Confirm?') : t('Restart')}
        </button>
      </div>
      {message && (
        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 leading-snug pt-0.5">
          {message}
        </div>
      )}
      {busy &&
        createPortal(
          <div className="fixed inset-0 z-[300] flex items-center justify-center bg-slate-950/70 text-white font-black text-sm">
            {t('Saving data and backup… please wait')}
          </div>,
          document.body
        )}
    </div>
  );
};
