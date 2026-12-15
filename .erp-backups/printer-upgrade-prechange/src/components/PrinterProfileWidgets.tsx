import React, { useEffect, useState } from 'react';
import {
  Barcode,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Laptop,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import { EmployeeUser } from '../types/erp';
import { erpStore } from '../services/erpStore';
import { isAdminRole } from '../services/security';
import { useLanguage } from '../i18n/LanguageContext';
import {
  BarcodePrinterProfile,
  BarcodeProfilePaperSize,
  BillPrinterProfile,
  BillProfilePaperSize,
  BUILTIN_BARCODE_PRINTERS,
  BUILTIN_BILL_PRINTERS,
  formatConnectionModeLabel,
  PrinterConnectionMode,
  PrinterKind,
  usePrinterProfiles,
} from '../services/printerProfileService';

interface PrinterProfileIndicatorBarProps {
  kind: PrinterKind;
  branchId?: string;
  currentUser?: EmployeeUser | null;
  activePaperLabel?: string;
  compact?: boolean;
  onProfileApplied?: (profile: BarcodePrinterProfile | BillPrinterProfile) => void;
}

export const PrinterProfileIndicatorBar: React.FC<PrinterProfileIndicatorBarProps> = ({
  kind,
  branchId,
  currentUser,
  activePaperLabel,
  compact = false,
  onProfileApplied,
}) => {
  const { t, dir } = useLanguage();
  const targetBranchId =
    branchId && branchId !== 'ALL'
      ? branchId
      : erpStore.activeBranchId !== 'ALL'
      ? erpStore.activeBranchId
      : erpStore.getDefaultBranchId();
  const branchObj = erpStore.branches.find((b) => b.id === targetBranchId);
  const resolvedBranchPrinter = erpStore.getResolvedPrinterConfig(targetBranchId);
  const resolvedBranchBarcode = erpStore.getResolvedBarcodePrinterConfig(targetBranchId);

  const {
    deviceLabel,
    barcodeProfile,
    barcodeSource,
    billProfile,
    billSource,
    savedBarcodePrinters,
    savedBillPrinters,
    savePrinterProfile,
    addCustomPrinterName,
  } = usePrinterProfiles(targetBranchId, resolvedBranchPrinter, resolvedBranchBarcode);

  const isBarcode = kind === 'barcode';
  const activeProfile = isBarcode ? barcodeProfile : billProfile;
  const activeSource = isBarcode ? barcodeSource : billSource;
  const savedList = isBarcode ? savedBarcodePrinters : savedBillPrinters;
  const isAdmin = currentUser ? isAdminRole(currentUser.role) : true;

  const [open, setOpen] = useState(false);
  const [selectedName, setSelectedName] = useState(activeProfile.printerName);
  const [newPrinterInput, setNewPrinterInput] = useState('');
  const [paperSize, setPaperSize] = useState<string>(activeProfile.paperSize);
  const [connMode, setConnMode] = useState<PrinterConnectionMode>(activeProfile.connectionMode);
  const [bridgeUrl, setBridgeUrl] = useState(activeProfile.bridgeUrl);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setSelectedName(activeProfile.printerName);
    setPaperSize(activeProfile.paperSize);
    setConnMode(activeProfile.connectionMode);
    setBridgeUrl(activeProfile.bridgeUrl);
  }, [
    activeProfile.printerName,
    activeProfile.paperSize,
    activeProfile.connectionMode,
    activeProfile.bridgeUrl,
  ]);

  const handleSave = async (scope: 'device' | 'both') => {
    const finalName = (newPrinterInput.trim() || selectedName).trim();
    if (!finalName) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (newPrinterInput.trim()) {
        await addCustomPrinterName(kind, finalName, scope === 'both' && isAdmin);
      }
      const patch = isBarcode
        ? ({
            printerName: finalName,
            paperSize: paperSize as BarcodeProfilePaperSize,
            connectionMode: connMode,
            bridgeUrl: bridgeUrl.trim() || 'http://127.0.0.1:9100/write',
          } satisfies Partial<BarcodePrinterProfile>)
        : ({
            printerName: finalName,
            paperSize: paperSize as BillProfilePaperSize,
            connectionMode: connMode,
            bridgeUrl: bridgeUrl.trim() || 'http://127.0.0.1:9100/write',
          } satisfies Partial<BillPrinterProfile>);

      const res = await savePrinterProfile(kind, patch, scope, currentUser);
      setNewPrinterInput('');
      setSelectedName(finalName);

      if (onProfileApplied) {
        onProfileApplied(
          isBarcode
            ? { ...barcodeProfile, ...(patch as Partial<BarcodePrinterProfile>) }
            : { ...billProfile, ...(patch as Partial<BillPrinterProfile>) }
        );
      }

      setFeedback(
        res.savedToCloud
          ? t('Saved "{name}" for this PC & synced to branch.', { name: finalName })
          : t('Saved "{name}" for this PC ({branch}).', {
              name: finalName,
              branch: branchObj?.name || t('Active Branch'),
            })
      );
      window.setTimeout(() => {
        setFeedback(null);
        setOpen(false);
      }, 1100);
    } finally {
      setBusy(false);
    }
  };

  const sourceLabel =
    activeSource === 'device'
      ? t('Saved on This PC')
      : activeSource === 'branch_cloud'
      ? t('Branch Cloud Default')
      : t('System Default');

  return (
    <div
      dir={dir}
      className={`no-print rounded-xl border ${
        isBarcode
          ? 'bg-cyan-50/75 dark:bg-cyan-950/25 border-cyan-200 dark:border-cyan-800/70'
          : 'bg-indigo-50/75 dark:bg-indigo-950/25 border-indigo-200 dark:border-indigo-800/70'
      } ${compact ? 'px-3 py-2' : 'px-3.5 py-2.5'} text-xs space-y-2`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg font-bold text-[10.5px] ${
              isBarcode
                ? 'bg-cyan-600 text-white'
                : 'bg-indigo-600 text-white'
            }`}
          >
            {isBarcode ? <Barcode className="w-3 h-3" /> : <FileText className="w-3 h-3" />}
            {isBarcode ? t('Barcode Printer') : t('Bill Printer')}
          </span>
          <span className="font-black text-slate-900 dark:text-white truncate ltr-keep">
            {activeProfile.printerName}
          </span>
          <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300 ltr-keep">
            · {activePaperLabel || activeProfile.paperSize} · {formatConnectionModeLabel(activeProfile.connectionMode)}
          </span>
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900/80 border border-slate-300/80 dark:border-slate-700 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
            <Laptop className="w-2.5 h-2.5" />
            {sourceLabel}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-cyan-500 text-slate-800 dark:text-slate-100 font-bold text-[11px] shrink-0 transition"
        >
          <Printer className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
          <span>{t('Change Printer')}</span>
          {open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
      </div>

      {open && (
        <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">
                {t('Select Saved Printer')}
              </label>
              <select
                value={selectedName}
                onChange={(e) => {
                  setSelectedName(e.target.value);
                  setNewPrinterInput('');
                }}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 text-base md:text-xs font-bold text-slate-900 dark:text-white"
              >
                {savedList.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">
                {t('Or Type New Printer Name')}
              </label>
              <input
                type="text"
                dir="ltr"
                value={newPrinterInput}
                onChange={(e) => setNewPrinterInput(e.target.value)}
                placeholder={isBarcode ? 'e.g. Zebra ZD220 / TSC' : 'e.g. Epson TM-T88 / HP A4'}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 text-base md:text-xs font-semibold text-slate-900 dark:text-white ltr-keep"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">
                {t('Paper / Label Size')}
              </label>
              {isBarcode ? (
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 text-base md:text-xs font-mono font-bold text-slate-900 dark:text-white"
                >
                  <option value="52x25">52×25mm (Zebra Default)</option>
                  <option value="50x25">50×25mm</option>
                  <option value="38x25">38×25mm</option>
                  <option value="40x30">40×30mm</option>
                  <option value="custom">Custom</option>
                </select>
              ) : (
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 text-base md:text-xs font-bold text-slate-900 dark:text-white"
                >
                  <option value="76mm">76mm (Epson TM-U220)</option>
                  <option value="80mm">80mm Thermal POS</option>
                  <option value="58mm">58mm Compact POS</option>
                  <option value="HALF_A4">A5 / Half-A4 Sheet</option>
                  <option value="A4">A4 Full Sheet</option>
                </select>
              )}
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">
                {t('Connection Mode')}
              </label>
              <select
                value={connMode}
                onChange={(e) => setConnMode(e.target.value as PrinterConnectionMode)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 text-base md:text-xs font-semibold text-slate-900 dark:text-white"
              >
                <option value="browser_driver">{t('Browser / OS Print Dialog')}</option>
                <option value="webusb">{t('Direct USB (WebUSB)')}</option>
                <option value="webserial">{t('Serial Port (WebSerial)')}</option>
                <option value="local_bridge">{t('Free Local Bridge (127.0.0.1:9100)')}</option>
              </select>
            </div>
          </div>

          {connMode === 'local_bridge' && (
            <div className="max-w-sm">
              <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">
                {t('Local Bridge URL')}
              </label>
              <input
                type="text"
                dir="ltr"
                value={bridgeUrl}
                onChange={(e) => setBridgeUrl(e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-base md:text-xs font-mono ltr-keep"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
              {t('PC')}: <strong>{deviceLabel}</strong> · {t('Branch')}:{' '}
              <strong>{branchObj?.name || targetBranchId}</strong>
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSave('device')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-bold text-[11px] transition"
              >
                <Save className="w-3 h-3" />
                {t('Save for This PC')}
              </button>
              {isAdmin && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSave('both')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-50 text-white font-bold text-[11px] transition"
                >
                  <RefreshCw className="w-3 h-3" />
                  {t('Save PC + Branch Default')}
                </button>
              )}
            </div>
          </div>

          {feedback && (
            <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface PrinterProfilesSettingsCardProps {
  currentUser: EmployeeUser;
  branchId?: string;
  onNotice?: (notice: { type: 'ok' | 'err'; text: string }) => void;
}

export const PrinterProfilesSettingsCard: React.FC<PrinterProfilesSettingsCardProps> = ({
  currentUser,
  branchId,
  onNotice,
}) => {
  const { t, dir } = useLanguage();
  const isAdmin = isAdminRole(currentUser.role);
  const branches = erpStore.branches;
  const [selectedBranchId, setSelectedBranchId] = useState<string>(() => {
    if (branchId && branchId !== 'ALL') return branchId;
    if (erpStore.activeBranchId !== 'ALL') return erpStore.activeBranchId;
    return branches[0]?.id || 'ALL';
  });

  const targetBranchObj = branches.find((b) => b.id === selectedBranchId);
  const {
    deviceLabel,
    barcodeProfile,
    barcodeSource,
    billProfile,
    billSource,
    savedBarcodePrinters,
    savedBillPrinters,
    syncedFromCloud,
    savePrinterProfile,
    addCustomPrinterName,
    removeCustomPrinterName,
    setDeviceLabel,
  } = usePrinterProfiles(
    selectedBranchId,
    targetBranchObj?.printerConfig,
    targetBranchObj?.barcodePrinterConfig
  );

  const [pcLabelDraft, setPcLabelDraft] = useState(deviceLabel);
  const [bcDraft, setBcDraft] = useState<BarcodePrinterProfile>(barcodeProfile);
  const [billDraft, setBillDraft] = useState<BillPrinterProfile>(billProfile);
  const [newBarcodeName, setNewBarcodeName] = useState('');
  const [newBillName, setNewBillName] = useState('');
  const [busyKind, setBusyKind] = useState<PrinterKind | null>(null);
  const [localMsg, setLocalMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setPcLabelDraft(deviceLabel);
  }, [deviceLabel]);

  useEffect(() => {
    setBcDraft(barcodeProfile);
  }, [
    selectedBranchId,
    barcodeProfile.printerName,
    barcodeProfile.paperSize,
    barcodeProfile.connectionMode,
    barcodeProfile.bridgeUrl,
  ]);

  useEffect(() => {
    setBillDraft(billProfile);
  }, [
    selectedBranchId,
    billProfile.printerName,
    billProfile.paperSize,
    billProfile.connectionMode,
    billProfile.bridgeUrl,
  ]);

  const notify = (type: 'ok' | 'err', text: string) => {
    setLocalMsg({ type, text });
    onNotice?.({ type, text });
  };

  const handleAddPrinter = async (kind: PrinterKind) => {
    const raw = kind === 'barcode' ? newBarcodeName : newBillName;
    const clean = raw.trim();
    if (!clean) return;
    await addCustomPrinterName(kind, clean, isAdmin);
    if (kind === 'barcode') {
      setBcDraft((prev) => ({ ...prev, printerName: clean }));
      setNewBarcodeName('');
    } else {
      setBillDraft((prev) => ({ ...prev, printerName: clean }));
      setNewBillName('');
    }
    notify('ok', t('Added printer "{name}" to saved list.', { name: clean }));
  };

  const handleSave = async (kind: PrinterKind, scope: 'device' | 'both') => {
    setBusyKind(kind);
    try {
      if (pcLabelDraft.trim() && pcLabelDraft.trim() !== deviceLabel) {
        setDeviceLabel(pcLabelDraft.trim());
      }
      const res =
        kind === 'barcode'
          ? await savePrinterProfile('barcode', bcDraft, scope, currentUser)
          : await savePrinterProfile('bill', billDraft, scope, currentUser);

      const savedName = kind === 'barcode' ? bcDraft.printerName : billDraft.printerName;
      notify(
        'ok',
        res.savedToCloud
          ? t('Saved "{name}" for this computer & synced branch cloud profile.', { name: savedName })
          : res.warning || t('Saved "{name}" for this computer ({pc}).', { name: savedName, pc: pcLabelDraft })
      );
    } catch (err: any) {
      notify('err', err?.message || t('Failed to save printer profile.'));
    } finally {
      setBusyKind(null);
    }
  };

  const builtinBarcodeSet = new Set(BUILTIN_BARCODE_PRINTERS.map((x) => x.toLowerCase()));
  const builtinBillSet = new Set(BUILTIN_BILL_PRINTERS.map((x) => x.toLowerCase()));

  return (
    <div
      dir={dir}
      className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-4 text-xs"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div>
          <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Printer className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            {t('Printer Settings — Saved Profiles per Computer & Branch')}
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {t('Configure Barcode and Bill printers separately for each computer or branch. Adding a new printer never requires code or layout changes.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1">
            <Laptop className="w-3.5 h-3.5 text-cyan-600" />
            <input
              type="text"
              value={pcLabelDraft}
              onChange={(e) => setPcLabelDraft(e.target.value)}
              onBlur={() => {
                if (pcLabelDraft.trim()) setDeviceLabel(pcLabelDraft.trim());
              }}
              aria-label={t('Computer / Counter Name')}
              className="w-36 bg-transparent font-bold text-slate-800 dark:text-slate-100 outline-none text-base md:text-xs"
              placeholder={t('Counter PC Name')}
            />
          </div>

          <select
            value={selectedBranchId}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-base md:text-xs font-bold text-slate-900 dark:text-white"
          >
            <option value="ALL">{t('All / Fallback Default')}</option>
            {branches.map((br) => (
              <option key={br.id} value={br.id}>
                {br.name} ({br.branchCode})
              </option>
            ))}
          </select>

          <span
            className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
              syncedFromCloud
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-100 dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            {syncedFromCloud ? t('Firestore Synced') : t('Local Storage Ready')}
          </span>
        </div>
      </div>

      {/* Two-Column Split: Barcode vs Bill Printer Profiles */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* LEFT: BARCODE / LABEL PRINTER PROFILE */}
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-cyan-200 dark:border-cyan-800/60 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-black text-slate-900 dark:text-white flex items-center gap-1.5">
              <Barcode className="w-4 h-4 text-cyan-600" />
              {t('Barcode / Label Printing')}
            </div>
            <span className="px-2 py-0.5 rounded bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800 text-cyan-800 dark:text-cyan-200 text-[10px] font-bold">
              {barcodeSource === 'device'
                ? t('This PC')
                : barcodeSource === 'branch_cloud'
                ? t('Branch Cloud')
                : t('Default')}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                {t('Active Barcode Printer')}
              </label>
              <select
                value={bcDraft.printerName}
                onChange={(e) => setBcDraft({ ...bcDraft, printerName: e.target.value })}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-2 text-base md:text-xs font-bold text-slate-900 dark:text-white"
              >
                {savedBarcodePrinters.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                {t('Add / Save New Label Printer')}
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  dir="ltr"
                  value={newBarcodeName}
                  onChange={(e) => setNewBarcodeName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddPrinter('barcode');
                    }
                  }}
                  placeholder="e.g. Zebra ZD220"
                  className="flex-1 min-w-0 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-base md:text-xs font-semibold text-slate-900 dark:text-white ltr-keep"
                />
                <button
                  type="button"
                  onClick={() => void handleAddPrinter('barcode')}
                  className="px-2.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> {t('Add')}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                {t('Sticker Label Size (52×25mm Preserved)')}
              </label>
              <select
                value={bcDraft.paperSize}
                onChange={(e) =>
                  setBcDraft({ ...bcDraft, paperSize: e.target.value as BarcodeProfilePaperSize })
                }
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-2 text-base md:text-xs font-mono font-bold text-slate-900 dark:text-white"
              >
                <option value="52x25">52×25mm (Zebra GC420t Standard)</option>
                <option value="50x25">50×25mm</option>
                <option value="38x25">38×25mm</option>
                <option value="40x30">40×30mm</option>
                <option value="custom">Custom Layout Size</option>
              </select>
            </div>

            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                {t('Driver / Connection')}
              </label>
              <select
                value={bcDraft.connectionMode}
                onChange={(e) =>
                  setBcDraft({
                    ...bcDraft,
                    connectionMode: e.target.value as PrinterConnectionMode,
                  })
                }
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-2 text-base md:text-xs font-semibold text-slate-900 dark:text-white"
              >
                <option value="browser_driver">{t('Browser / OS Print Dialog')}</option>
                <option value="webusb">{t('Direct USB (WebUSB)')}</option>
                <option value="webserial">{t('Serial Port (WebSerial)')}</option>
                <option value="local_bridge">{t('Free Local Bridge (127.0.0.1:9100)')}</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {savedBarcodePrinters.map((p) => {
              const selected = p === bcDraft.printerName;
              const isCustom = !builtinBarcodeSet.has(p.toLowerCase());
              return (
                <span
                  key={p}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10.5px] font-semibold ${
                    selected
                      ? 'bg-cyan-600 border-cyan-600 text-white'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setBcDraft({ ...bcDraft, printerName: p })}
                    className="ltr-keep"
                  >
                    {p}
                  </button>
                  {isCustom && (
                    <button
                      type="button"
                      onClick={() => removeCustomPrinterName('barcode', p)}
                      aria-label={`Remove ${p}`}
                      className="opacity-70 hover:opacity-100"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  )}
                </span>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={busyKind === 'barcode'}
              onClick={() => void handleSave('barcode', 'device')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-bold text-[11px]"
            >
              <Save className="w-3.5 h-3.5" />
              {t('Save Barcode Printer (This PC)')}
            </button>
            {isAdmin && (
              <button
                type="button"
                disabled={busyKind === 'barcode'}
                onClick={() => void handleSave('barcode', 'both')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-[11px]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {t('Save PC + Branch')}
              </button>
            )}
          </div>
        </div>

        {/* RIGHT: BILL / RECEIPT PRINTER PROFILE */}
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800/60 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-black text-slate-900 dark:text-white flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-indigo-600" />
              {t('Bill / Receipt Printing')}
            </div>
            <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200 text-[10px] font-bold">
              {billSource === 'device'
                ? t('This PC')
                : billSource === 'branch_cloud'
                ? t('Branch Cloud')
                : t('Default')}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                {t('Active Bill Printer')}
              </label>
              <select
                value={billDraft.printerName}
                onChange={(e) => setBillDraft({ ...billDraft, printerName: e.target.value })}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-2 text-base md:text-xs font-bold text-slate-900 dark:text-white"
              >
                {savedBillPrinters.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                {t('Add / Save New Bill Printer')}
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  dir="ltr"
                  value={newBillName}
                  onChange={(e) => setNewBillName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddPrinter('bill');
                    }
                  }}
                  placeholder="e.g. Epson TM-U220 / HP A4"
                  className="flex-1 min-w-0 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-base md:text-xs font-semibold text-slate-900 dark:text-white ltr-keep"
                />
                <button
                  type="button"
                  onClick={() => void handleAddPrinter('bill')}
                  className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> {t('Add')}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                {t('Remembered Bill Paper Format')}
              </label>
              <select
                value={billDraft.paperSize}
                onChange={(e) =>
                  setBillDraft({ ...billDraft, paperSize: e.target.value as BillProfilePaperSize })
                }
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-2 text-base md:text-xs font-bold text-slate-900 dark:text-white"
              >
                <option value="76mm">76mm (Epson TM-U220)</option>
                <option value="80mm">80mm Thermal POS</option>
                <option value="58mm">58mm Compact POS</option>
                <option value="HALF_A4">A5 / Half-A4 Invoice</option>
                <option value="A4">A4 Classic / Modern Sheet</option>
              </select>
            </div>

            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                {t('Driver / Connection')}
              </label>
              <select
                value={billDraft.connectionMode}
                onChange={(e) =>
                  setBillDraft({
                    ...billDraft,
                    connectionMode: e.target.value as PrinterConnectionMode,
                  })
                }
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-2 text-base md:text-xs font-semibold text-slate-900 dark:text-white"
              >
                <option value="browser_driver">{t('Browser / OS Print Dialog')}</option>
                <option value="webusb">{t('Direct USB (WebUSB)')}</option>
                <option value="webserial">{t('Serial Port (WebSerial)')}</option>
                <option value="local_bridge">{t('Free Local Bridge (127.0.0.1:9100)')}</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {savedBillPrinters.map((p) => {
              const selected = p === billDraft.printerName;
              const isCustom = !builtinBillSet.has(p.toLowerCase());
              return (
                <span
                  key={p}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10.5px] font-semibold ${
                    selected
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setBillDraft({ ...billDraft, printerName: p })}
                    className="ltr-keep"
                  >
                    {p}
                  </button>
                  {isCustom && (
                    <button
                      type="button"
                      onClick={() => removeCustomPrinterName('bill', p)}
                      aria-label={`Remove ${p}`}
                      className="opacity-70 hover:opacity-100"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  )}
                </span>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={busyKind === 'bill'}
              onClick={() => void handleSave('bill', 'device')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-[11px]"
            >
              <Save className="w-3.5 h-3.5" />
              {t('Save Bill Printer (This PC)')}
            </button>
            {isAdmin && (
              <button
                type="button"
                disabled={busyKind === 'bill'}
                onClick={() => void handleSave('bill', 'both')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-[11px]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {t('Save PC + Branch')}
              </button>
            )}
          </div>
        </div>
      </div>

      {localMsg && (
        <div
          className={`px-3 py-2 rounded-xl border text-[11px] font-semibold flex items-center gap-2 ${
            localMsg.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{localMsg.text}</span>
        </div>
      )}
    </div>
  );
};
