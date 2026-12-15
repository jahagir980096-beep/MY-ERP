import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  isNonEmptyErpSnapshot,
  saveSilentLocalAutoBackup,
  loadLatestSilentLocalAutoBackup,
} from '../localFolderBackup';

describe('Crash-Safe Silent PC Auto-Backup & Offline Recovery', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('rejects empty, malformed, or unhydrated snapshots so existing backups are never overwritten', () => {
    expect(isNonEmptyErpSnapshot('')).toBe(false);
    expect(isNonEmptyErpSnapshot('not-json')).toBe(false);
    expect(isNonEmptyErpSnapshot('{}')).toBe(false);
    expect(
      isNonEmptyErpSnapshot(
        JSON.stringify({
          app: 'MY ERP SHOP',
          database: {
            branches: [],
            sales: [],
            purchases: [],
            accessories: [],
            mobilePhones: [],
            watches: [],
            stockBatches: [],
            parties: [],
            cashbook: [],
          },
        })
      )
    ).toBe(false);
  });

  it('accepts valid ERP snapshots containing stock, sales, or purchases', () => {
    const validSnap = JSON.stringify({
      app: 'MY ERP SHOP',
      database: {
        branches: [{ id: 'br-1', name: 'Main Branch' }],
        accessories: [{ id: 'acc-1', name: 'USB-C Cable', stock: 12 }],
        sales: [],
      },
    });
    expect(isNonEmptyErpSnapshot(validSnap)).toBe(true);
  });

  it('skips saving empty snapshots and never triggers browser download popups', async () => {
    const createElement = vi.fn();
    vi.stubGlobal('document', { createElement });
    const emptySnap = JSON.stringify({
      app: 'MY ERP SHOP',
      database: { branches: [], sales: [], accessories: [] },
    });

    const res = await saveSilentLocalAutoBackup(emptySnap);
    expect(res.ok).toBe(false);
    expect(res.mode).toBe('skipped');
    expect(createElement).not.toHaveBeenCalledWith('a');
  });

  it('saves silently to Electron atomic disk bridge without any browser download popup and loads it back for offline recovery', async () => {
    const validSnap = JSON.stringify({
      app: 'MY ERP SHOP',
      database: {
        branches: [{ id: 'br-1', name: 'Al Wakra' }],
        accessories: [{ id: 'acc-1', name: 'Tempered Glass', stock: 25 }],
        stockBatches: [{ id: 'sb-1', itemId: 'acc-1', remainingQty: 25 }],
      },
    });

    let storedOnDisk = '';
    vi.stubGlobal('window', {
      myErpDesktop: {
      autoBackup: {
        save: vi.fn(async (jsonContent: string) => {
          storedOnDisk = jsonContent;
          return {
            ok: true,
            fileName: 'MY_ERP_SHOP_Auto_2026-12-08.json',
            savedAt: '2026-12-08T10:00:00.000Z',
          };
        }),
        loadLatest: vi.fn(async () => ({
          ok: true,
          fileName: 'latest-auto-backup.json',
          jsonContent: storedOnDisk,
          savedAt: '2026-12-08T10:00:00.000Z',
        })),
      },
      },
    });

    const createElement = vi.fn();
    vi.stubGlobal('document', { createElement });
    const saveRes = await saveSilentLocalAutoBackup(validSnap);
    expect(saveRes.ok).toBe(true);
    expect(saveRes.mode).toBe('electron-disk');
    expect(createElement).not.toHaveBeenCalledWith('a');

    const loadRes = await loadLatestSilentLocalAutoBackup();
    expect(loadRes.ok).toBe(true);
    expect(loadRes.source).toBe('electron-disk');
    expect(loadRes.jsonContent).toBe(validSnap);
  });
});
