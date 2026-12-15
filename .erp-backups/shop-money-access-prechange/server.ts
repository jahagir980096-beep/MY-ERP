import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  detectServerMdbCapabilities,
  extractMdbBufferOnServer,
  MAX_MDB_UPLOAD_BYTES,
} from './server/mdbExtractor';
import {
  isLegacyDummyBranch,
  isLegacyDummyEmployee,
} from './src/utils/dummySeedGuard';
import {
  APP_BUILD_NUMBER,
  APP_RELEASE_DATE,
  APP_RELEASE_NOTES,
  APP_VERSION,
} from './src/config/appVersion';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);
const offlineUpdater = require('./electron/offlineUpdater.cjs');
const networkPrinter = require('./electron/networkPrinter.cjs');

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const DATA_DIR = path.resolve(__dirname, '.erp-data');
const CLOUD_STATUS_FILE = path.join(DATA_DIR, 'admin-cloud.json');
const SYNC_STATE_FILE = path.join(DATA_DIR, 'sync-state.json');
const MIGRATION_REPORTS_DIR = path.join(DATA_DIR, 'migration-reports');
const SERVER_UPDATES_DIR = path.join(DATA_DIR, 'software-updates');
const MAX_OFFLINE_ZIP_UPLOAD_BYTES = 180 * 1024 * 1024;

const ALLOWED_SYNC_COLLECTIONS = new Set([
  'settings',
  'branches',
  'branch_transfers',
  'transfer_service_charges',
  'users',
  'custom_roles',
  'mobile_inventory',
  'watch_inventory',
  'accessory_inventory',
  'stock_batches',
  'no_stock_services',
  'purchases',
  'sales',
  'held_invoices',
  'service_jobs',
  'parties',
  'party_transactions',
  'payment_vouchers',
  'driver_collections',
  'driver_collection_tasks',
  'sales_returns',
  'purchase_returns',
  'warranty_tickets',
  'warranty_collection_tasks',
  'cashbook',
  'daily_cash',
  'stock_adjustments',
  'stock_check_sessions',
  'stock_shortage_bills',
  'attendance',
  'advances',
  'salaries',
  'documents',
  'cloud_backups',
  'recovery_logs',
  'audit_logs',
  'erp_audit_logs',
  'login_history',
  'branch_presence',
  'staff_notifications',
  'password_requests',
  'import_logs',
  'system_settings',
]);

const BRANCH_SCOPED_RELAY_KEYS = new Set([
  'mobile_inventory',
  'watch_inventory',
  'accessory_inventory',
  'stock_batches',
  'purchases',
  'sales',
  'held_invoices',
  'service_jobs',
  'party_transactions',
  'payment_vouchers',
  'driver_collections',
  'driver_collection_tasks',
  'warranty_collection_tasks',
  'sales_returns',
  'purchase_returns',
  'warranty_tickets',
  'cashbook',
  'daily_cash',
  'stock_adjustments',
  'stock_check_sessions',
  'stock_shortage_bills',
  'attendance',
  'advances',
  'salaries',
  'documents',
  'password_requests',
  'branch_presence',
  'audit_logs',
  'login_history',
]);

const TRANSFER_RELAY_KEYS = new Set([
  'branch_transfers',
  'transfer_service_charges',
]);

const ADMIN_ONLY_WRITE_RELAY_KEYS = new Set([
  'users',
  'custom_roles',
  'system_settings',
  'erp_audit_logs',
  'import_logs',
  'recovery_logs',
]);

const PROTECTED_GMAIL_SETTINGS_KEYS = [
  'adminCloudConnected',
  'adminCloudEmail',
  'adminCloudConnectedAt',
  'adminCloudConnectedBy',
  'adminCloudRevokedNotice',
  'adminBackupEmail',
  'recoveryEmail',
  'autoDailyBackupEnabled',
  'autoWeeklyBackupEnabled',
  'googleDriveConnected',
  'googleDriveFolderId',
  'googleDriveFolderName',
];

function isAdminSyncRole(roleRaw: string | undefined): boolean {
  const r = String(roleRaw || '').trim().toLowerCase();
  return r === 'super_admin' || r === 'owner' || r === 'branch_admin' || r === 'admin';
}

function resolveRequestBranchScope(req: express.Request): { isRestricted: boolean; branchId: string } {
  const roleHeader = typeof req.headers['x-erp-role'] === 'string' ? req.headers['x-erp-role'].trim() : '';
  const branchHeader = typeof req.headers['x-erp-branch-id'] === 'string' ? req.headers['x-erp-branch-id'].trim() : '';
  if (!roleHeader) {
    return { isRestricted: false, branchId: '' };
  }
  if (isAdminSyncRole(roleHeader)) {
    return { isRestricted: false, branchId: branchHeader };
  }
  const cleanBranch = branchHeader && branchHeader !== 'ALL' ? branchHeader : '';
  return { isRestricted: true, branchId: cleanBranch };
}

function itemBelongsToBranch(key: string, item: any, branchId: string): boolean {
  if (!item || typeof item !== 'object') return false;
  if (BRANCH_SCOPED_RELAY_KEYS.has(key)) {
    return String(item.branchId || '').trim() === branchId;
  }
  if (TRANSFER_RELAY_KEYS.has(key)) {
    return String(item.fromBranchId || '').trim() === branchId || String(item.toBranchId || '').trim() === branchId;
  }
  if (key === 'parties') {
    return item.id === 'party-cash' || item.isSharedSupplier === true || String(item.branchId || '').trim() === branchId;
  }
  if (key === 'no_stock_services') {
    const br = String(item.branchId || '').trim();
    return !br || br === 'ALL' || br === branchId;
  }
  return true;
}

function filterCollectionsForBranch(collections: Record<string, any>, branchId: string): Record<string, any> {
  const filtered: Record<string, any> = {};
  for (const [key, val] of Object.entries(collections || {})) {
    if (key === 'erp_audit_logs' || key === 'import_logs' || key === 'recovery_logs') {
      continue;
    }
    if (
      Array.isArray(val) &&
      (BRANCH_SCOPED_RELAY_KEYS.has(key) ||
        TRANSFER_RELAY_KEYS.has(key) ||
        key === 'parties' ||
        key === 'no_stock_services')
    ) {
      filtered[key] = branchId ? val.filter((item) => itemBelongsToBranch(key, item, branchId)) : [];
    } else if (key === 'staff_notifications' && Array.isArray(val)) {
      filtered[key] = branchId
        ? val.filter((n) => {
            const nBr = String(n?.branchId || '').trim();
            return !nBr || nBr === 'ALL' || nBr === branchId;
          })
        : [];
    } else {
      filtered[key] = val;
    }
  }
  return filtered;
}

function mergeBranchScopedArray(key: string, existingArr: any[], incomingArr: any[], branchId: string): any[] {
  const safeExisting = Array.isArray(existingArr) ? existingArr : [];
  const safeIncoming = Array.isArray(incomingArr) ? incomingArr : [];
  // Keep all records belonging to OTHER branches completely untouched
  const preservedForeign = safeExisting.filter((item) => !itemBelongsToBranch(key, item, branchId));
  // Only accept incoming records belonging to the caller's locked branch (auto-binding missing branchId on branch-scoped keys)
  const acceptedLocal: any[] = [];
  for (const rawItem of safeIncoming) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = { ...rawItem };
    if (BRANCH_SCOPED_RELAY_KEYS.has(key)) {
      const br = String(item.branchId || '').trim();
      if (!br || br === 'ALL') {
        item.branchId = branchId;
      } else if (br !== branchId) {
        continue;
      }
    } else if (!itemBelongsToBranch(key, item, branchId)) {
      continue;
    }
    acceptedLocal.push(item);
  }
  const byId = new Map<string, any>();
  for (const item of preservedForeign) {
    const id = String(item?.id || '');
    if (id) byId.set(id, item);
  }
  for (const item of acceptedLocal) {
    const id = String(item?.id || '');
    if (id) byId.set(id, item);
  }
  return Array.from(byId.values());
}

function resolveFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (parsed && typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
        return parsed.projectId.trim();
      }
    }
  } catch {
    // Fallback to empty if config file unavailable
  }
  return '';
}

const FIREBASE_PROJECT_ID = resolveFirebaseProjectId();
const GOOGLE_CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let cachedCertsExpiry = 0;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < cachedCertsExpiry && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Unable to load Google token verification certificates.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(86400, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  cachedCerts = certs;
  cachedCertsExpiry = Date.now() + maxAgeSec * 1000;
  return cachedCerts;
}

function decodeBase64UrlJson<T = Record<string, any>>(segment: string): T {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as T;
}

interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  email_verified?: boolean;
  firebase?: { sign_in_provider?: string };
}

async function verifyFirebaseIdToken(req: express.Request): Promise<VerifiedFirebaseToken | null> {
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3 || !FIREBASE_PROJECT_ID) return null;

  try {
    const [headerB64, payloadB64, sigB64] = parts;
    const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
    const payload = decodeBase64UrlJson<Record<string, any>>(payloadB64);

    if (header.alg !== 'RS256' || !header.kid) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128) return null;

    const certs = await getGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigNorm = sigB64.replace(/-/g, '+').replace(/_/g, '/');
    const sigBuf = Buffer.from(sigNorm + '='.repeat((4 - (sigNorm.length % 4)) % 4), 'base64');
    if (!verifier.verify(cert, sigBuf)) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      email_verified: Boolean(payload.email_verified),
      firebase: payload.firebase,
    };
  } catch {
    return null;
  }
}

async function requireAuthenticatedUser(
  req: express.Request,
  res: express.Response
): Promise<VerifiedFirebaseToken | null> {
  const verified = await verifyFirebaseIdToken(req);
  if (!verified) {
    res.status(401).json({ ok: false, error: 'Authentication required. Sign in to access this endpoint.' });
    return null;
  }
  return verified;
}

interface ServerAdminCloudRecord {
  connected: boolean;
  email: string;
  displayName?: string;
  uid?: string;
  connectedAt?: string;
  connectedBy?: string;
  lastSyncAt?: string;
  lastBackupAt?: string;
  backupStatus?: 'completed' | 'failed' | 'idle';
  revoked?: boolean;
  revokedReason?: string;
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readCloudRecord(): ServerAdminCloudRecord {
  try {
    ensureDataDir();
    if (!fs.existsSync(CLOUD_STATUS_FILE)) {
      return { connected: false, email: '', backupStatus: 'idle', revoked: false };
    }
    const raw = fs.readFileSync(CLOUD_STATUS_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return { connected: false, email: '', backupStatus: 'idle', revoked: false };
  }
}

function writeCloudRecord(record: ServerAdminCloudRecord) {
  ensureDataDir();
  fs.writeFileSync(CLOUD_STATUS_FILE, JSON.stringify(record, null, 2), 'utf8');
}

function sanitizeCloudStatusForClient(rec: ServerAdminCloudRecord) {
  return {
    connected: Boolean(rec.connected && !rec.revoked),
    email: rec.email || '',
    displayName: rec.displayName || '',
    connectedAt: rec.connectedAt || '',
    connectedBy: rec.connectedBy || '',
    lastSyncAt: rec.lastSyncAt || '',
    lastBackupAt: rec.lastBackupAt || '',
    backupStatus: rec.backupStatus || 'idle',
    revoked: Boolean(rec.revoked),
    revokedReason: rec.revokedReason || '',
  };
}

function readSharedSyncState(): { updatedAt: string; collections: Record<string, any> } {
  try {
    ensureDataDir();
    if (!fs.existsSync(SYNC_STATE_FILE)) {
      return { updatedAt: '', collections: {} };
    }
    return JSON.parse(fs.readFileSync(SYNC_STATE_FILE, 'utf8'));
  } catch {
    return { updatedAt: '', collections: {} };
  }
}

function writeSharedSyncState(state: { updatedAt: string; collections: Record<string, any> }) {
  ensureDataDir();
  fs.writeFileSync(SYNC_STATE_FILE, JSON.stringify(state), 'utf8');
}

async function startServer() {
  const app = express();

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'my-erp-shop', timestamp: new Date().toISOString() });
  });

  // Permanent Admin-Managed Google Cloud Status (shared safely across authorized PCs/devices)
  app.get('/api/cloud/admin-status', (_req, res) => {
    const rec = readCloudRecord();
    res.json({ ok: true, status: sanitizeCloudStatusForClient(rec) });
  });

  app.post('/api/cloud/admin-connect', async (req, res) => {
    const verified = await requireAuthenticatedUser(req, res);
    if (!verified) return;

    const { role, email, displayName, connectedBy } = req.body || {};
    const isAdminRole = role === 'super_admin' || role === 'owner' || role === 'admin';
    if (!isAdminRole) {
      return res.status(403).json({
        ok: false,
        error: 'Only Admin or Super Admin is authorized to connect or manage the global backup Google/Gmail Account.',
      });
    }
    const resolvedEmail = (verified.email || (typeof email === 'string' ? email : '')).trim().slice(0, 160);
    if (!resolvedEmail || !resolvedEmail.includes('@')) {
      return res.status(400).json({ ok: false, error: 'Valid Google email is required.' });
    }
    const now = new Date().toISOString();
    const prev = readCloudRecord();
    const next: ServerAdminCloudRecord = {
      connected: true,
      email: resolvedEmail,
      displayName: typeof displayName === 'string' ? displayName.trim().slice(0, 120) : prev.displayName,
      uid: verified.uid,
      connectedAt: prev.connectedAt || now,
      connectedBy: typeof connectedBy === 'string' ? connectedBy.trim().slice(0, 120) : resolvedEmail,
      lastSyncAt: now,
      lastBackupAt: prev.lastBackupAt || now,
      backupStatus: 'completed',
      revoked: false,
      revokedReason: '',
    };
    writeCloudRecord(next);
    return res.json({ ok: true, status: sanitizeCloudStatusForClient(next) });
  });

  app.post('/api/cloud/admin-disconnect', async (req, res) => {
    const verified = await requireAuthenticatedUser(req, res);
    if (!verified) return;

    const { role, revokedReason } = req.body || {};
    if (!role || !isAdminSyncRole(String(role))) {
      return res.status(403).json({
        ok: false,
        error: 'Access Denied: Only Admin users can disconnect or remove the linked Gmail ID.',
      });
    }
    const next: ServerAdminCloudRecord = {
      connected: false,
      email: '',
      revoked: Boolean(revokedReason),
      revokedReason: typeof revokedReason === 'string' ? revokedReason.slice(0, 200) : '',
      backupStatus: 'idle',
    };
    writeCloudRecord(next);
    return res.json({ ok: true, status: sanitizeCloudStatusForClient(next) });
  });

  const sanitizeRelayMasterCollections = (cols: Record<string, any>): Record<string, any> => {
    const out: Record<string, any> = { ...cols };
    if (Array.isArray(out.branches)) {
      out.branches = out.branches.filter((b: any) => b && typeof b === 'object' && b.id && !isLegacyDummyBranch(b));
    }
    if (Array.isArray(out.users)) {
      out.users = out.users.filter((u: any) => u && typeof u === 'object' && u.id && !isLegacyDummyEmployee(u));
    }
    return out;
  };

  // Shared Multi-Device Synchronization Relay (requires verified Firebase session)
  app.get('/api/sync/state', async (req, res) => {
    const verified = await requireAuthenticatedUser(req, res);
    if (!verified) return;
    const state = readSharedSyncState();
    const scope = resolveRequestBranchScope(req);
    const cleanedCols = sanitizeRelayMasterCollections(state.collections || {});
    const collections = scope.isRestricted
      ? filterCollectionsForBranch(cleanedCols, scope.branchId)
      : cleanedCols;
    const cloud = sanitizeCloudStatusForClient(readCloudRecord());
    res.json({ ok: true, cloud, updatedAt: state.updatedAt, collections });
  });

  app.post('/api/sync/state', async (req, res) => {
    const verified = await requireAuthenticatedUser(req, res);
    if (!verified) return;
    try {
      const { collections, markBackupStatus } = req.body || {};
      if (!collections || typeof collections !== 'object' || Array.isArray(collections)) {
        return res.status(400).json({ ok: false, error: 'Missing collections payload.' });
      }
      const scope = resolveRequestBranchScope(req);
      const existing = readSharedSyncState();
      const mergedCollections: Record<string, any> = Object.assign(
        Object.create(null),
        sanitizeRelayMasterCollections(existing.collections || {})
      );
      for (const [key, val] of Object.entries(collections)) {
        if (val === undefined || !ALLOWED_SYNC_COLLECTIONS.has(key)) continue;
        // Merge branches by ID while blocking legacy dummy seeds and enforcing monotonic soft-delete
        if (key === 'branches' && Array.isArray(val)) {
          const byId = new Map<string, any>();
          const prevBranches = Array.isArray(mergedCollections.branches) ? mergedCollections.branches : [];
          for (const b of prevBranches) {
            if (b && typeof b === 'object' && b.id && !isLegacyDummyBranch(b)) {
              byId.set(String(b.id), b);
            }
          }
          for (const b of val) {
            if (!b || typeof b !== 'object' || !b.id || isLegacyDummyBranch(b)) continue;
            const prev = byId.get(String(b.id));
            if (prev?.isDeleted && !b.isDeleted) {
              // Never allow a stale client to resurrect a soft-deleted branch
              continue;
            }
            byId.set(String(b.id), b);
          }
          mergedCollections.branches = Array.from(byId.values());
          continue;
        }
        // Merge users by ID while blocking legacy dummy workers and enforcing monotonic soft-delete
        if (key === 'users' && Array.isArray(val)) {
          if (scope.isRestricted) continue;
          const byId = new Map<string, any>();
          const prevUsers = Array.isArray(mergedCollections.users) ? mergedCollections.users : [];
          for (const u of prevUsers) {
            if (u && typeof u === 'object' && u.id && !isLegacyDummyEmployee(u)) {
              byId.set(String(u.id), u);
            }
          }
          for (const u of val) {
            if (!u || typeof u !== 'object' || !u.id || isLegacyDummyEmployee(u)) continue;
            const prev = byId.get(String(u.id));
            if (prev?.isDeleted && !u.isDeleted) {
              continue;
            }
            byId.set(String(u.id), u);
          }
          mergedCollections.users = Array.from(byId.values());
          continue;
        }
        // Protect Admin Gmail / Cloud account keys on settings from any non-admin mutation or disconnect
        if (key === 'settings' && val && typeof val === 'object' && !Array.isArray(val)) {
          if (scope.isRestricted) {
            const prevSettings =
              mergedCollections.settings && typeof mergedCollections.settings === 'object'
                ? mergedCollections.settings
                : {};
            const safeNext: Record<string, any> = { ...prevSettings, ...val };
            for (const gKey of PROTECTED_GMAIL_SETTINGS_KEYS) {
              if (gKey in prevSettings) {
                safeNext[gKey] = prevSettings[gKey];
              } else {
                delete safeNext[gKey];
              }
            }
            mergedCollections.settings = safeNext;
            continue;
          }
          mergedCollections.settings = val;
          continue;
        }
        if (scope.isRestricted) {
          if (ADMIN_ONLY_WRITE_RELAY_KEYS.has(key)) {
            continue;
          }
          if (!scope.branchId) {
            continue;
          }
          if (
            Array.isArray(val) &&
            (BRANCH_SCOPED_RELAY_KEYS.has(key) ||
              TRANSFER_RELAY_KEYS.has(key) ||
              key === 'parties' ||
              key === 'no_stock_services')
          ) {
            mergedCollections[key] = mergeBranchScopedArray(
              key,
              Array.isArray(mergedCollections[key]) ? mergedCollections[key] : [],
              val,
              scope.branchId
            );
            continue;
          }
        }
        mergedCollections[key] = val;
      }
      const now = new Date().toISOString();
      const updated = { updatedAt: now, collections: { ...mergedCollections } };
      writeSharedSyncState(updated);

      const cloud = readCloudRecord();
      if (cloud.connected) {
        cloud.lastSyncAt = now;
        if (markBackupStatus === 'completed' || markBackupStatus === 'failed') {
          cloud.backupStatus = markBackupStatus;
          cloud.lastBackupAt = now;
        }
        writeCloudRecord(cloud);
      }

      return res.json({
        ok: true,
        updatedAt: now,
        cloud: sanitizeCloudStatusForClient(cloud),
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Sync relay error' });
    }
  });

  // Helper: enforce Admin / Super Admin role on sensitive database migration endpoints
  const requireAdminMigrationAccess = async (
    req: express.Request,
    res: express.Response
  ): Promise<VerifiedFirebaseToken | null> => {
    const verified = await requireAuthenticatedUser(req, res);
    if (!verified) return null;
    const roleHeader = typeof req.headers['x-erp-role'] === 'string' ? req.headers['x-erp-role'].trim() : '';
    if (roleHeader && !isAdminSyncRole(roleHeader)) {
      res.status(403).json({
        ok: false,
        error:
          'Only Admin or Super Admin can execute database migration endpoints. (केवल Admin / Super Admin ही .mdb माइग्रेशन चला सकते हैं।)',
      });
      return null;
    }
    return verified;
  };

  // Report available server-side Access extraction engines (Node mdb-reader, Python pyodbc, ODBC driver, mdbtools)
  app.get('/api/migration/capabilities', async (req, res) => {
    const verified = await requireAdminMigrationAccess(req, res);
    if (!verified) return;
    try {
      const capabilities = detectServerMdbCapabilities();
      return res.json({
        ok: true,
        capabilities,
      });
    } catch (err: any) {
      return res.status(500).json({
        ok: false,
        error: err?.message || 'Failed to detect MDB extraction capabilities.',
      });
    }
  });

  // Parse legacy Microsoft Access (.mdb / .accdb) database buffers on the server (full schema, relationships, unlimited rows)
  app.post(
    '/api/migration/parse-access',
    express.raw({ type: '*/*', limit: '160mb' }),
    async (req, res) => {
      const verified = await requireAdminMigrationAccess(req, res);
      if (!verified) return;
      try {
        const rawFilename = String(req.headers['x-file-name'] || 'database.mdb').trim().slice(0, 200);
        // Optional password via header — NEVER logged
        const rawPasswordHeader = typeof req.headers['x-mdb-password'] === 'string' ? req.headers['x-mdb-password'] : '';
        let decodedPassword = '';
        if (rawPasswordHeader) {
          try {
            decodedPassword = Buffer.from(rawPasswordHeader, 'base64').toString('utf8');
          } catch {
            decodedPassword = rawPasswordHeader;
          }
        }

        let buf: Buffer | null = null;
        if (Buffer.isBuffer(req.body)) {
          buf = req.body;
        } else if (req.body && typeof req.body === 'object' && typeof (req.body as any).base64 === 'string') {
          buf = Buffer.from((req.body as any).base64, 'base64');
        }

        if (!buf || buf.length === 0) {
          return res.status(400).json({
            ok: false,
            error:
              'Empty file buffer received. Please select a valid .mdb or .accdb Access database file. (खाली फाइल मिली — कृपया सही .mdb डेटाबेस चुनें।)',
          });
        }

        if (buf.length > MAX_MDB_UPLOAD_BYTES) {
          return res.status(413).json({
            ok: false,
            error: `File exceeds ${(MAX_MDB_UPLOAD_BYTES / (1024 * 1024)).toFixed(0)} MB safety limit.`,
          });
        }

        const result = await extractMdbBufferOnServer(buf, {
          fileName: rawFilename,
          password: decodedPassword || undefined,
        });

        return res.json(result);
      } catch (err: any) {
        return res.status(400).json({
          ok: false,
          error:
            err?.message ||
            'Failed to parse Access database. Ensure the file is a valid, uncorrupted .mdb file or export tables to .xlsx/.csv.',
        });
      }
    }
  );

  // Persist sanitized post-import financial reconciliation & audit report on local server
  app.post('/api/migration/save-report', async (req, res) => {
    const verified = await requireAdminMigrationAccess(req, res);
    if (!verified) return;
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : null;
      if (!body || typeof body.reportId !== 'string') {
        return res.status(400).json({ ok: false, error: 'Missing migration report payload.' });
      }
      const safeId = body.reportId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
      if (safeId.length < 4) {
        return res.status(400).json({ ok: false, error: 'Invalid migration report identifier.' });
      }
      ensureDataDir();
      if (!fs.existsSync(MIGRATION_REPORTS_DIR)) {
        fs.mkdirSync(MIGRATION_REPORTS_DIR, { recursive: true });
      }
      const baseDirResolved = path.resolve(MIGRATION_REPORTS_DIR);
      const targetFile = path.resolve(baseDirResolved, `${safeId}.json`);
      if (!targetFile.startsWith(baseDirResolved + path.sep)) {
        return res.status(400).json({ ok: false, error: 'Invalid report file path.' });
      }
      const serialized = JSON.stringify(
        {
          ...body,
          reportId: safeId,
          savedByUid: verified.uid,
          savedAt: new Date().toISOString(),
        },
        null,
        2
      );
      if (Buffer.byteLength(serialized, 'utf8') > 5 * 1024 * 1024) {
        return res.status(413).json({ ok: false, error: 'Migration report exceeds 5 MB limit.' });
      }
      fs.writeFileSync(targetFile, serialized, 'utf8');
      return res.json({ ok: true, reportId: safeId });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed to save migration report.' });
    }
  });

  // Rate-limited audit context endpoint for sensitive Admin confirmations (returns sanitized IP for erp_audit_logs)
  const adminActionRateMap = new Map<string, { count: number; resetAt: number }>();
  app.post('/api/admin/audit-context', async (req, res) => {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const rawIp = forwarded || req.socket?.remoteAddress || 'unknown';
    const ipAddress = rawIp.slice(0, 64);

    const now = Date.now();
    const entry = adminActionRateMap.get(ipAddress);
    if (entry && now < entry.resetAt) {
      entry.count += 1;
      if (entry.count > 20) {
        const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
        return res.status(429).json({ ok: false, ipAddress, retryAfterSec, error: 'Too many verification attempts.' });
      }
    } else {
      adminActionRateMap.set(ipAddress, { count: 1, resetAt: now + 60_000 });
    }

    const verified = await verifyFirebaseIdToken(req);
    return res.json({
      ok: true,
      ipAddress,
      authenticated: Boolean(verified),
      timestamp: new Date().toISOString(),
    });
  });

  // --- Offline & Online Software Update State & ZIP Package Management (Local Server Mode) ---
  const getServerUpdateFallbackInfo = () => ({
    version: APP_VERSION,
    buildNumber: APP_BUILD_NUMBER,
    releaseDate: APP_RELEASE_DATE,
    releaseNotes: APP_RELEASE_NOTES,
    existingInstallPath: __dirname,
  });

  app.get('/api/updates/state', (_req, res) => {
    try {
      ensureDataDir();
      const state = offlineUpdater.getInstalledUpdateState(
        SERVER_UPDATES_DIR,
        getServerUpdateFallbackInfo()
      );
      return res.json({ ok: true, state });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed to read update state.' });
    }
  });

  app.post(
    '/api/updates/validate-zip',
    express.raw({ type: '*/*', limit: '180mb' }),
    async (req, res) => {
      const verified = await requireAdminMigrationAccess(req, res);
      if (!verified) return;
      try {
        const rawFilename = String(req.headers['x-file-name'] || 'update-package.zip').trim().slice(0, 200);
        const buf = Buffer.isBuffer(req.body) ? req.body : null;
        if (!buf || buf.length === 0) {
          return res.status(400).json({ ok: false, error: 'Empty ZIP package received.' });
        }
        if (buf.length > MAX_OFFLINE_ZIP_UPLOAD_BYTES) {
          return res.status(413).json({ ok: false, error: 'ZIP package exceeds 180 MB safety limit.' });
        }
        const state = offlineUpdater.getInstalledUpdateState(
          SERVER_UPDATES_DIR,
          getServerUpdateFallbackInfo()
        );
        const validation = offlineUpdater.validateOfflineZipPackage(
          { buffer: buf, fileName: rawFilename },
          {
            currentVersion: state.installedVersion,
            currentBuildNumber: state.buildNumber,
          }
        );
        return res.json(validation);
      } catch (err: any) {
        return res.status(400).json({ ok: false, error: err?.message || 'ZIP validation failed.' });
      }
    }
  );

  app.post(
    '/api/updates/install-zip',
    express.raw({ type: '*/*', limit: '180mb' }),
    async (req, res) => {
      const verified = await requireAdminMigrationAccess(req, res);
      if (!verified) return;
      try {
        const rawFilename = String(req.headers['x-file-name'] || 'update-package.zip').trim().slice(0, 200);
        const buf = Buffer.isBuffer(req.body) ? req.body : null;
        if (!buf || buf.length === 0) {
          return res.status(400).json({ ok: false, error: 'Empty ZIP package received.' });
        }
        if (buf.length > MAX_OFFLINE_ZIP_UPLOAD_BYTES) {
          return res.status(413).json({ ok: false, error: 'ZIP package exceeds 180 MB safety limit.' });
        }
        ensureDataDir();
        const result = offlineUpdater.installOfflineZipPackage(
          { buffer: buf, fileName: rawFilename },
          {
            appDataDir: SERVER_UPDATES_DIR,
            erpDataDir: DATA_DIR,
            fallbackInfo: getServerUpdateFallbackInfo(),
          }
        );
        return res.status(result.ok ? 200 : 400).json(result);
      } catch (err: any) {
        return res.status(500).json({ ok: false, error: err?.message || 'Offline ZIP installation failed.' });
      }
    }
  );

  app.post('/api/updates/rollback', async (req, res) => {
    const verified = await requireAdminMigrationAccess(req, res);
    if (!verified) return;
    try {
      const result = offlineUpdater.rollbackFromBackup(SERVER_UPDATES_DIR, {
        fallbackInfo: getServerUpdateFallbackInfo(),
        reason: 'Admin initiated manual rollback from Software Update Center.',
      });
      return res.status(result.ok ? 200 : 400).json(result);
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Rollback failed.' });
    }
  });

  // --- Secure Web App LAN Print Relay (Zebra ZPL II + Epson ESC/POS over Raw TCP Port 9100) ---
  const printRelayRateMap = new Map<string, { count: number; resetAt: number }>();
  const checkPrintRelayRateLimit = (req: express.Request, uid: string): { allowed: boolean; retryAfterSec: number } => {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const clientIp = (forwarded || req.socket?.remoteAddress || 'local').slice(0, 64);
    const key = `${uid}:${clientIp}`;
    const now = Date.now();
    if (printRelayRateMap.size > 1000) {
      for (const [k, v] of printRelayRateMap.entries()) {
        if (now >= v.resetAt) printRelayRateMap.delete(k);
      }
    }
    const entry = printRelayRateMap.get(key);
    if (entry && now < entry.resetAt) {
      entry.count += 1;
      if (entry.count > 60) {
        return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
      }
      return { allowed: true, retryAfterSec: 0 };
    }
    printRelayRateMap.set(key, { count: 1, resetAt: now + 60_000 });
    return { allowed: true, retryAfterSec: 0 };
  };

  app.get('/api/print/capabilities', async (req, res) => {
    const verified = await requireAuthenticatedUser(req, res);
    if (!verified) return;
    return res.json({
      ok: true,
      relayAvailable: true,
      defaultPort: networkPrinter.DEFAULT_RAW_TCP_PORT,
      maxPayloadBytes: networkPrinter.MAX_RAW_PRINT_BYTES,
      protocols: ['zpl', 'escpos'],
      allowedNetworks: ['192.168.0.0/16', '10.0.0.0/8', '172.16.0.0/12'],
    });
  });

  app.post('/api/print/test-tcp', async (req, res) => {
    const verified = await requireAuthenticatedUser(req, res);
    if (!verified) return;
    const rate = checkPrintRelayRateLimit(req, verified.uid);
    if (!rate.allowed) {
      return res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        message: `Too many printer test requests. Please wait ${rate.retryAfterSec}s.`,
      });
    }
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const result = await networkPrinter.testTcpPrinterConnection({
      ipAddress: typeof body.ipAddress === 'string' ? body.ipAddress : '',
      port: body.port,
      timeoutMs: body.timeoutMs,
    });
    const status = result.ok
      ? 200
      : result.code === 'INVALID_IP' || result.code === 'BLOCKED_IP' || result.code === 'INVALID_PORT'
      ? 400
      : 502;
    return res.status(status).json(result);
  });

  app.post('/api/print/send-tcp', async (req, res) => {
    const verified = await requireAuthenticatedUser(req, res);
    if (!verified) return;
    const rate = checkPrintRelayRateLimit(req, verified.uid);
    if (!rate.allowed) {
      return res.status(429).json({
        ok: false,
        bytesSent: 0,
        code: 'RATE_LIMITED',
        message: `Too many print relay requests. Please wait ${rate.retryAfterSec}s.`,
      });
    }
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const result = await networkPrinter.sendRawTcpPrintJob({
      ipAddress: typeof body.ipAddress === 'string' ? body.ipAddress : '',
      port: body.port,
      dataBase64: typeof body.dataBase64 === 'string' ? body.dataBase64 : undefined,
      dataText: typeof body.dataText === 'string' ? body.dataText : undefined,
      timeoutMs: body.timeoutMs,
    });
    const status = result.ok
      ? 200
      : result.code === 'INVALID_IP' ||
        result.code === 'BLOCKED_IP' ||
        result.code === 'INVALID_PORT' ||
        result.code === 'EMPTY_PAYLOAD' ||
        result.code === 'PAYLOAD_TOO_LARGE'
      ? 400
      : 502;
    return res.status(status).json(result);
  });

  // --- Read-Only Verified Project Export ZIP Download Route (Strictly Allowlisted & Path-Confined) ---
  const PROJECT_EXPORT_DIR = path.resolve(__dirname, 'release-exports');
  const ALLOWED_PROJECT_ZIP_NAME_RE = /^MY-ERP-SHOP-(?:Project-)?v\d+\.\d+\.\d+\.zip(\.sha256)?$/;
  app.get('/api/exports/project-zip/:fileName', (req, res) => {
    const fileName = String(req.params.fileName || '').trim();
    if (!ALLOWED_PROJECT_ZIP_NAME_RE.test(fileName)) {
      return res.status(400).json({ ok: false, error: 'Invalid export archive filename.' });
    }
    const targetFile = path.resolve(PROJECT_EXPORT_DIR, fileName);
    if (!targetFile.startsWith(PROJECT_EXPORT_DIR + path.sep)) {
      return res.status(400).json({ ok: false, error: 'Path confinement check failed.' });
    }
    if (!fs.existsSync(targetFile)) {
      return res.status(404).json({ ok: false, error: 'Export archive not found.' });
    }
    try {
      const lstat = fs.lstatSync(targetFile);
      if (lstat.isSymbolicLink() || !lstat.isFile()) {
        return res.status(400).json({ ok: false, error: 'Invalid export archive target.' });
      }
      const isSha = fileName.endsWith('.sha256');
      res.setHeader('Content-Type', isSha ? 'text/plain; charset=utf-8' : 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.setHeader('Cache-Control', 'no-store');
      return res.sendFile(targetFile);
    } catch {
      return res.status(500).json({ ok: false, error: 'Unable to read export archive.' });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
      plugins: [
        {
          name: 'disable-vite-client-ws-when-hmr-off',
          enforce: 'post',
          transform(code, id) {
            const cleanId = id.split('?')[0].replace(/\\/g, '/');
            if (cleanId.endsWith('/vite/dist/client/client.mjs')) {
              return {
                code: code.replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR/WS disabled in middleware mode */'
                ),
                map: null,
              };
            }
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    offlineUpdater.markRestartCompleted(SERVER_UPDATES_DIR);
    const resolvedBundle = offlineUpdater.resolveActiveDistDir(
      SERVER_UPDATES_DIR,
      path.resolve(__dirname, 'dist'),
      APP_VERSION
    );
    app.use(express.static(resolvedBundle.distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(resolvedBundle.distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MY ERP SHOP Server listening on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`);
  });
}

startServer();
