import { useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import {
  auth,
  classifyFirestoreFailure,
  db,
  ensureCloudSession,
  handleFirestoreError,
  isFirestoreQuotaCircuitOpen,
  onFirebaseAuthChange,
  onQuotaCircuitChange,
  OperationType,
} from '../firebase';
import { isAdminRole } from './security';
import { EmployeeUser } from '../types/erp';

export type BarcodeStickerPreset = '38x25' | '40x30' | '50x25' | '52x25' | 'custom';
export type ZebraPrintMethod = 'DIRECT_THERMAL' | 'THERMAL_TRANSFER';
export type ZebraMediaType = 'GAP_NOTCH' | 'BLACK_MARK' | 'CONTINUOUS';
export type ZebraTearDivisionMode = 'NONE' | 'TEAR_OFF' | 'PEEL_OFF' | 'CUTTER';
export type ZebraCutterMode = 'NEVER' | 'AFTER_EACH_LABEL' | 'AFTER_BATCH';
export type ZebraConnectionType = 'browser_direct' | 'webusb' | 'webserial' | 'network_bridge';

export interface ZebraGC420tConfig {
  printerModel: 'ZEBRA_GC420t';
  dpi: 203;
  preset: BarcodeStickerPreset;
  widthMm: number;
  heightMm: number;
  gapMm: number;
  labelTopDots: number;
  labelShiftDots: number;
  printMethod: ZebraPrintMethod;
  mediaType: ZebraMediaType;
  tearDivisionMode: ZebraTearDivisionMode;
  gapMarkHeight: number;
  cutterMode: ZebraCutterMode;
  darkness: number;
  printSpeed: number;
  fontSizePx: number;
  barcodeHeightPx: number;
  showSellingPrice: boolean;
  showPriceCode: boolean;
  showItemCode: boolean;
  showSecondaryName: boolean;
  connectionType: ZebraConnectionType;
  bridgeUrl: string;
  updatedAt?: string;
  updatedBy?: string;
}

export const ZEBRA_CONFIG_COLLECTION = 'system_settings';
export const ZEBRA_CONFIG_DOC_ID = 'zebra_gc420t_config';
export const ZEBRA_CONFIG_PATH = `${ZEBRA_CONFIG_COLLECTION}/${ZEBRA_CONFIG_DOC_ID}`;
const LOCAL_CACHE_KEY = 'my_shop_erp_zebra_gc420t_config_v2';

export const DEFAULT_ZEBRA_GC420T_CONFIG: ZebraGC420tConfig = {
  printerModel: 'ZEBRA_GC420t',
  dpi: 203,
  preset: '52x25',
  widthMm: 52,
  heightMm: 25,
  gapMm: 2,
  labelTopDots: 0,
  labelShiftDots: 0,
  printMethod: 'DIRECT_THERMAL',
  mediaType: 'GAP_NOTCH',
  tearDivisionMode: 'NONE',
  gapMarkHeight: 0.12,
  cutterMode: 'NEVER',
  darkness: 18,
  printSpeed: 3,
  fontSizePx: 9,
  barcodeHeightPx: 24,
  showSellingPrice: true,
  showPriceCode: true,
  showItemCode: true,
  showSecondaryName: true,
  connectionType: 'browser_direct',
  bridgeUrl: 'http://127.0.0.1:9100/write',
};

function clamp(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export function sanitizeZebraGC420tConfig(
  raw?: Partial<ZebraGC420tConfig> | null
): ZebraGC420tConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const widthMm = clamp(Number(src.widthMm ?? DEFAULT_ZEBRA_GC420T_CONFIG.widthMm), 20, 120, 52);
  const heightMm = clamp(Number(src.heightMm ?? DEFAULT_ZEBRA_GC420T_CONFIG.heightMm), 15, 100, 25);
  const preset: BarcodeStickerPreset =
    src.preset === '38x25' ||
    src.preset === '40x30' ||
    src.preset === '50x25' ||
    src.preset === '52x25' ||
    src.preset === 'custom'
      ? src.preset
      : widthMm === 52 && heightMm === 25
      ? '52x25'
      : widthMm === 50 && heightMm === 25
      ? '50x25'
      : widthMm === 38 && heightMm === 25
      ? '38x25'
      : widthMm === 40 && heightMm === 30
      ? '40x30'
      : 'custom';

  const printMethod: ZebraPrintMethod =
    src.printMethod === 'THERMAL_TRANSFER' ? 'THERMAL_TRANSFER' : 'DIRECT_THERMAL';
  const mediaType: ZebraMediaType =
    src.mediaType === 'BLACK_MARK' || src.mediaType === 'CONTINUOUS'
      ? src.mediaType
      : 'GAP_NOTCH';
  const tearDivisionMode: ZebraTearDivisionMode =
    src.tearDivisionMode === 'TEAR_OFF' ||
    src.tearDivisionMode === 'PEEL_OFF' ||
    src.tearDivisionMode === 'CUTTER'
      ? src.tearDivisionMode
      : 'NONE';
  const cutterMode: ZebraCutterMode =
    src.cutterMode === 'AFTER_EACH_LABEL' || src.cutterMode === 'AFTER_BATCH'
      ? src.cutterMode
      : 'NEVER';
  const gapMarkHeight = Number(
    clamp(Number(src.gapMarkHeight ?? DEFAULT_ZEBRA_GC420T_CONFIG.gapMarkHeight), 0.01, 1.0, 0.12).toFixed(2)
  );
  const connectionType: ZebraConnectionType =
    src.connectionType === 'webusb' ||
    src.connectionType === 'webserial' ||
    src.connectionType === 'network_bridge'
      ? src.connectionType
      : 'browser_direct';

  return {
    printerModel: 'ZEBRA_GC420t',
    dpi: 203,
    preset,
    widthMm,
    heightMm,
    gapMm: clamp(Number(src.gapMm ?? DEFAULT_ZEBRA_GC420T_CONFIG.gapMm), 0, 20, 2),
    labelTopDots: Math.round(clamp(Number(src.labelTopDots ?? 0), -120, 120, 0)),
    labelShiftDots: Math.round(clamp(Number(src.labelShiftDots ?? 0), -120, 120, 0)),
    printMethod,
    mediaType,
    tearDivisionMode,
    gapMarkHeight,
    cutterMode,
    darkness: Math.round(clamp(Number(src.darkness ?? DEFAULT_ZEBRA_GC420T_CONFIG.darkness), 0, 30, 18)),
    printSpeed: Math.round(clamp(Number(src.printSpeed ?? DEFAULT_ZEBRA_GC420T_CONFIG.printSpeed), 2, 4, 3)),
    fontSizePx: clamp(Number(src.fontSizePx ?? DEFAULT_ZEBRA_GC420T_CONFIG.fontSizePx), 7, 14, 9),
    barcodeHeightPx: Math.round(
      clamp(Number(src.barcodeHeightPx ?? DEFAULT_ZEBRA_GC420T_CONFIG.barcodeHeightPx), 14, 42, 24)
    ),
    showSellingPrice: src.showSellingPrice !== false,
    showPriceCode: src.showPriceCode !== false,
    showItemCode: src.showItemCode !== false,
    showSecondaryName: src.showSecondaryName !== false,
    connectionType,
    bridgeUrl:
      typeof src.bridgeUrl === 'string' && src.bridgeUrl.trim()
        ? src.bridgeUrl.trim().slice(0, 200)
        : DEFAULT_ZEBRA_GC420T_CONFIG.bridgeUrl,
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt.slice(0, 50) : undefined,
    updatedBy: typeof src.updatedBy === 'string' ? src.updatedBy.slice(0, 100) : undefined,
  };
}

function readLocalCache(): ZebraGC420tConfig {
  try {
    if (typeof window === 'undefined') return { ...DEFAULT_ZEBRA_GC420T_CONFIG };
    const raw = window.localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return { ...DEFAULT_ZEBRA_GC420T_CONFIG };
    return sanitizeZebraGC420tConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_ZEBRA_GC420T_CONFIG };
  }
}

function writeLocalCache(cfg: ZebraGC420tConfig): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(cfg));
    }
  } catch {
    // Ignore storage quota restrictions
  }
}

type Listener = (cfg: ZebraGC420tConfig, meta: { syncedFromCloud: boolean; syncError: string | null }) => void;

class ZebraGC420tConfigStore {
  private current: ZebraGC420tConfig = readLocalCache();
  private syncedFromCloud = false;
  private syncError: string | null = null;
  private listeners = new Set<Listener>();
  private unsubSnapshot: (() => void) | null = null;
  private initialized = false;

  getSnapshot(): ZebraGC420tConfig {
    return this.current;
  }

  getMeta(): { syncedFromCloud: boolean; syncError: string | null } {
    return { syncedFromCloud: this.syncedFromCloud, syncError: this.syncError };
  }

  private emit() {
    const meta = this.getMeta();
    this.listeners.forEach((fn) => fn(this.current, meta));
  }

  private detachSnapshot() {
    if (this.unsubSnapshot) {
      try {
        this.unsubSnapshot();
      } catch {}
      this.unsubSnapshot = null;
    }
  }

  private attachSnapshot() {
    if (this.unsubSnapshot) return;
    if (!auth.currentUser || isFirestoreQuotaCircuitOpen()) return;
    const ref = doc(db, ZEBRA_CONFIG_COLLECTION, ZEBRA_CONFIG_DOC_ID);
    this.unsubSnapshot = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const next = sanitizeZebraGC420tConfig(snap.data() as Partial<ZebraGC420tConfig>);
          this.current = next;
          writeLocalCache(next);
        }
        this.syncedFromCloud = true;
        this.syncError = null;
        this.emit();
      },
      (err) => {
        const diag = classifyFirestoreFailure(err, { collection: ZEBRA_CONFIG_COLLECTION });
        const msg = err instanceof Error ? err.message : String(err);
        this.syncError = msg;
        if (diag?.category === 'quota_exceeded') {
          this.detachSnapshot();
        }
        this.emit();
        try {
          handleFirestoreError(err, OperationType.GET, ZEBRA_CONFIG_PATH);
        } catch {
          // Logged structurally via handleFirestoreError; keep UI functional with cached settings
        }
      }
    );
  }

  init() {
    if (this.initialized) return;
    this.initialized = true;

    onQuotaCircuitChange((open) => {
      if (open) {
        this.detachSnapshot();
      } else if (auth.currentUser) {
        this.attachSnapshot();
      }
    });

    onFirebaseAuthChange((user) => {
      if (user) {
        this.attachSnapshot();
      } else {
        this.detachSnapshot();
      }
    });

    if (auth.currentUser) {
      this.attachSnapshot();
    } else if (!isFirestoreQuotaCircuitOpen()) {
      void ensureCloudSession().then((u) => {
        if (u) this.attachSnapshot();
      });
    }
  }

  subscribe(listener: Listener): () => void {
    this.init();
    this.listeners.add(listener);
    listener(this.current, this.getMeta());
    return () => {
      this.listeners.delete(listener);
    };
  }

  setLocalPreview(nextRaw: Partial<ZebraGC420tConfig>) {
    const next = sanitizeZebraGC420tConfig({ ...this.current, ...nextRaw });
    this.current = next;
    writeLocalCache(next);
    this.emit();
  }

  async saveToFirestore(
    nextRaw: Partial<ZebraGC420tConfig>,
    currentUser?: EmployeeUser
  ): Promise<{ savedToCloud: boolean; config: ZebraGC420tConfig; warning?: string }> {
    if (currentUser && !isAdminRole(currentUser.role)) {
      throw new Error('Only Admin or Super Admin can modify global Zebra GC420t barcode settings.');
    }

    const sanitized = sanitizeZebraGC420tConfig({
      ...this.current,
      ...nextRaw,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || auth.currentUser?.email || 'Admin',
    });

    this.current = sanitized;
    writeLocalCache(sanitized);
    this.emit();

    let activeUser = auth.currentUser;
    if (!activeUser) {
      activeUser = await ensureCloudSession().catch(() => null);
    }

    if (!activeUser) {
      return {
        savedToCloud: false,
        config: sanitized,
        warning: 'Saved locally (offline). Will sync to Firestore once online.',
      };
    }

    try {
      const ref = doc(db, ZEBRA_CONFIG_COLLECTION, ZEBRA_CONFIG_DOC_ID);
      await setDoc(ref, sanitized, { merge: true });
      this.syncedFromCloud = true;
      this.syncError = null;
      this.emit();
      return { savedToCloud: true, config: sanitized };
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, ZEBRA_CONFIG_PATH);
      } catch (wrapped) {
        const message = wrapped instanceof Error ? wrapped.message : String(err);
        this.syncError = message;
        this.emit();
        return {
          savedToCloud: false,
          config: sanitized,
          warning: 'Saved locally; Firestore cloud sync reported an error.',
        };
      }
      return { savedToCloud: false, config: sanitized };
    }
  }
}

export const zebraConfigStore = new ZebraGC420tConfigStore();

export function useZebraGC420tConfig() {
  const [config, setConfig] = useState<ZebraGC420tConfig>(() => zebraConfigStore.getSnapshot());
  const [meta, setMeta] = useState(() => zebraConfigStore.getMeta());

  useEffect(() => {
    return zebraConfigStore.subscribe((nextCfg, nextMeta) => {
      setConfig(nextCfg);
      setMeta(nextMeta);
    });
  }, []);

  const saveConfig = async (
    patch: Partial<ZebraGC420tConfig>,
    currentUser?: EmployeeUser
  ) => {
    return zebraConfigStore.saveToFirestore(patch, currentUser);
  };

  return {
    config,
    syncedFromCloud: meta.syncedFromCloud,
    syncError: meta.syncError,
    saveConfig,
    setLocalPreview: (patch: Partial<ZebraGC420tConfig>) => zebraConfigStore.setLocalPreview(patch),
  };
}
