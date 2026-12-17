import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Power, RotateCcw, Loader2 } from 'lucide-react';
import { erpStore } from '../services/erpStore';
import { saveSilentLocalAutoBackup } from '../services/localFolderBackup';

type Action = 'shutdown' | 'restart';

const bounded = (p: Promise<unknown>, ms: number) =>
  Promise.race([p.catch(() => undefined), new Promise((r) => setTimeout(r, ms))]);

/** Sidebar buttons: save data, back up, then ask Windows to shut down or restart (desktop EXE only). */
export const PowerControls: React.FC = () => {
  const [confirm, setConfirm] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const bridge = (window as any).myErpDesktop;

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
      setMessage('Backup saved. Windows is closing…');
    } catch (err) {
      setMessage(`Not done: ${err instanceof Error ? err.message : 'backup failed'}`);
      setBusy(false);
    }
  };

  const onClick = (action: Action) => {
    if (!bridge?.power) {
      setMessage('Shutdown and Restart work only in the Windows EXE app.');
    } else if (confirm !== action) {
      setConfirm(action);
      setMessage('Click again to confirm.');
    } else {
      setConfirm(null);
      void run(action);
    }
  };

  const base =
    'flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-white font-bold disabled:opacity-60';

  return (
    <div className="space-y-1">
      <div className="flex gap-1.5">
        <button type="button" disabled={busy} onClick={() => onClick('shutdown')} className={`${base} bg-rose-600`}>
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Power className="w-3.5 h-3.5" />}
          {confirm === 'shutdown' ? 'Confirm?' : 'Shutdown'}
        </button>
        <button type="button" disabled={busy} onClick={() => onClick('restart')} className={`${base} bg-amber-600`}>
          <RotateCcw className="w-3.5 h-3.5" />
          {confirm === 'restart' ? 'Confirm?' : 'Restart'}
        </button>
      </div>
      {message && <div className="font-semibold text-slate-700 dark:text-slate-300">{message}</div>}
      {busy &&
        createPortal(
          <div className="fixed inset-0 z-[300] flex items-center justify-center bg-slate-950/70 text-white font-black text-sm">
            Saving data and backup… please wait
          </div>,
          document.body
        )}
    </div>
  );
};
