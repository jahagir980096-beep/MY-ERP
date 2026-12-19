import * as firebaseAppPkg from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  User,
} from 'firebase/auth';
import * as firestorePkg from 'firebase/firestore';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDoc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import defaultFirebaseConfig from '../firebase-applet-config.json';

const rawFirebaseConfig = (defaultFirebaseConfig ?? {}) as {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
};

export const resolvedFirebaseConfig = {
  apiKey: String(rawFirebaseConfig.apiKey ?? '').trim(),
  authDomain: String(rawFirebaseConfig.authDomain ?? '').trim(),
  projectId: String(rawFirebaseConfig.projectId ?? '').trim(),
  storageBucket: String(rawFirebaseConfig.storageBucket ?? '').trim(),
  messagingSenderId: String(rawFirebaseConfig.messagingSenderId ?? '').trim(),
  appId: String(rawFirebaseConfig.appId ?? '').trim(),
};

const firebaseConfig = resolvedFirebaseConfig;

const app = firebaseAppPkg.initializeApp(firebaseConfig);

const configuredDbId = String(rawFirebaseConfig.firestoreDatabaseId ?? '').trim() || undefined;
let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(
    app,
    {
      ignoreUndefinedProperties: true,
      experimentalAutoDetectLongPolling: true,
      experimentalLongPollingOptions: { timeoutSeconds: 8 },
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    },
    configuredDbId
  );
} catch {
  firestoreInstance = configuredDbId ? getFirestore(app, configuredDbId) : getFirestore(app);
}

export const db = firestoreInstance;
export const auth = getAuth(app);
export const authPersistenceReady = setPersistence(auth, browserLocalPersistence).catch(() => {});

const firestoreBackendOfflineListeners = new Set<(detail: string) => void>();
let lastFirestoreNetworkDesired: boolean | null = null;

export function onFirestoreBackendOffline(listener: (detail: string) => void): () => void {
  firestoreBackendOfflineListeners.add(listener);
  return () => {
    firestoreBackendOfflineListeners.delete(listener);
  };
}

export async function setFirestoreNetworkEnabled(enabled: boolean): Promise<void> {
  if (isAutomatedTestRuntime()) return;
  if (lastFirestoreNetworkDesired === enabled) return;
  lastFirestoreNetworkDesired = enabled;
  try {
    const fn = enabled
      ? (firestorePkg as Record<string, any>).enableNetwork
      : (firestorePkg as Record<string, any>).disableNetwork;
    if (typeof fn === 'function') {
      await fn(db);
    }
  } catch {
    // Allow future retries if toggle failed
    lastFirestoreNetworkDesired = null;
  }
}

// Route Firestore's 10s backend-unreachable fallback notice into clean Offline-First mode
// instead of emitting an unhandled console.error, while preserving all real Firebase errors.
(function setupFirestoreOfflineLogRouter() {
  if (typeof window === 'undefined' || isAutomatedTestRuntime()) return;
  const onLogFn = (firebaseAppPkg as Record<string, any>).onLog;
  const setFsLogLevelFn = (firestorePkg as Record<string, any>).setLogLevel;
  if (typeof onLogFn !== 'function' || typeof setFsLogLevelFn !== 'function') return;

  let lastOfflineNoticeAt = 0;
  try {
    onLogFn(
      (params: { level?: string; message?: string; type?: string }) => {
        const msg = String(params?.message || '');
        const loggerType = String(params?.type || '');
        const isExpectedOfflineWarning =
          loggerType.includes('firestore') &&
          (msg.includes('Could not reach Cloud Firestore backend') ||
            msg.includes("Backend didn't respond within") ||
            msg.includes('the client is offline'));

        if (isExpectedOfflineWarning) {
          const now = Date.now();
          if (now - lastOfflineNoticeAt > 15_000) {
            lastOfflineNoticeAt = now;
            console.info(
              '[Offline-First] Cloud Firestore backend unreachable — operating safely on local offline cache.'
            );
          }
          firestoreBackendOfflineListeners.forEach((fn) => {
            try {
              fn(msg);
            } catch {
              // Ignore listener errors
            }
          });
          return;
        }

        if (params?.level === 'error') {
          console.error(`[${new Date().toISOString()}]  ${loggerType || 'firebase'}: ${msg}`);
        }
      },
      { level: 'error' }
    );
    setFsLogLevelFn('silent');
  } catch {
    // Keep default Firebase logger behavior if environment restricts onLog
  }
})();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Ephemeral in-memory Google Drive OAuth token — NEVER stored in localStorage, sessionStorage, or Firestore.
let memoryDriveAccessToken: string | null = null;
let memoryDriveTokenExpiresAt = 0;

export function getDriveAccessToken(): string | null {
  if (!memoryDriveAccessToken) return null;
  if (memoryDriveTokenExpiresAt && Date.now() >= memoryDriveTokenExpiresAt) {
    memoryDriveAccessToken = null;
    memoryDriveTokenExpiresAt = 0;
    return null;
  }
  return memoryDriveAccessToken;
}

export function setDriveAccessToken(token: string | null, expiresInSeconds = 3300): void {
  memoryDriveAccessToken = token;
  memoryDriveTokenExpiresAt = token ? Date.now() + expiresInSeconds * 1000 : 0;
}

export function clearDriveAccessToken(): void {
  memoryDriveAccessToken = null;
  memoryDriveTokenExpiresAt = 0;
}

export function isPopupBlockedError(err: unknown): boolean {
  const text = String((err as any)?.code || (err as any)?.message || err || '').toLowerCase();
  return (
    text.includes('auth/popup-blocked') ||
    text.includes('popup-blocked') ||
    text.includes('popup_blocked') ||
    text.includes('auth/cancelled-popup-request')
  );
}

export function isEmbeddedIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

const PENDING_DRIVE_OAUTH_KEY = 'myshoperp_pending_drive_oauth_v1';

export function hasPendingDriveConnectRedirect(): boolean {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(PENDING_DRIVE_OAUTH_KEY) === '1';
  } catch {
    return false;
  }
}

export function clearPendingDriveConnectRedirect(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(PENDING_DRIVE_OAUTH_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
}

let redirectPromise: Promise<User | null> | null = null;
let lastRedirectNotice: string | null = null;

export type DriveOAuthUnavailableCode =
  | 'oauth_403_access_denied'
  | 'iframe_blocked'
  | 'drive_api_403'
  | 'redirect_cancelled'
  | 'auth_error'
  | null;

export interface DriveOAuthAvailability {
  unavailable: boolean;
  code: DriveOAuthUnavailableCode;
  message: string | null;
}

const DRIVE_UNAVAILABLE_SESSION_KEY = 'myshoperp_drive_oauth_unavailable_v1';

let driveUnavailableState: DriveOAuthAvailability = (() => {
  try {
    if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem(DRIVE_UNAVAILABLE_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed.unavailable && parsed.message) {
          return {
            unavailable: true,
            code: parsed.code || 'auth_error',
            message: String(parsed.message),
          };
        }
      }
    }
  } catch {
    // Ignore storage restriction
  }
  return { unavailable: false, code: null, message: null };
})();

export function getDriveOAuthAvailability(): DriveOAuthAvailability {
  return { ...driveUnavailableState };
}

export function setDriveOAuthUnavailable(
  code: Exclude<DriveOAuthUnavailableCode, null>,
  message: string
): void {
  driveUnavailableState = { unavailable: true, code, message };
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(DRIVE_UNAVAILABLE_SESSION_KEY, JSON.stringify(driveUnavailableState));
    }
  } catch {
    // Ignore storage restriction
  }
}

export function clearDriveOAuthUnavailable(): void {
  driveUnavailableState = { unavailable: false, code: null, message: null };
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(DRIVE_UNAVAILABLE_SESSION_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
}

export function getLastRedirectAuthNotice(): string | null {
  return lastRedirectNotice;
}

export function clearLastRedirectAuthNotice(): void {
  lastRedirectNotice = null;
}

export function isOAuthVerificationBlockedError(err: unknown): boolean {
  const text = String((err as any)?.code || (err as any)?.message || err || '').toLowerCase();
  return (
    text.includes('access_denied') ||
    text.includes('verification') ||
    text.includes('403') ||
    text.includes('unverified') ||
    text.includes('org_internal')
  );
}

const DRIVE_403_USER_MESSAGE =
  'Google Drive OAuth blocked by Google (Error 403: access_denied — App Testing Mode). Add jahagir8525@gmail.com under Test Users or publish the OAuth Consent Screen in Google Cloud Console. Meanwhile, Firebase Cloud Backup and Local JSON Backup are active and ready below.';

function inspectUrlOAuthError(): { code: string; desc: string } | null {
  try {
    if (typeof window === 'undefined') return null;
    const searchParams = new URLSearchParams(window.location.search || '');
    const hashRaw = (window.location.hash || '').replace(/^#/, '');
    const hashParams = new URLSearchParams(hashRaw.includes('=') ? hashRaw : '');
    const errCode = searchParams.get('error') || hashParams.get('error') || '';
    const errDesc = searchParams.get('error_description') || hashParams.get('error_description') || '';
    if (!errCode) return null;
    return { code: errCode, desc: errDesc };
  } catch {
    return null;
  }
}

export function resolveFirebaseRedirectResult(): Promise<User | null> {
  if (redirectPromise) return redirectPromise;
  redirectPromise = (async () => {
    await authPersistenceReady;
    const wasPendingDrive = hasPendingDriveConnectRedirect();
    const urlErr = inspectUrlOAuthError();
    if (urlErr && isOAuthVerificationBlockedError(`${urlErr.code} ${urlErr.desc}`)) {
      clearPendingDriveConnectRedirect();
      setDriveOAuthUnavailable('oauth_403_access_denied', DRIVE_403_USER_MESSAGE);
      lastRedirectNotice = DRIVE_403_USER_MESSAGE;
      return auth.currentUser;
    }

    try {
      const result = await getRedirectResult(auth);
      if (result) {
        const cred = GoogleAuthProvider.credentialFromResult(result);
        if (cred?.accessToken) {
          setDriveAccessToken(cred.accessToken);
          clearDriveOAuthUnavailable();
        } else if (wasPendingDrive) {
          clearPendingDriveConnectRedirect();
          setDriveOAuthUnavailable(
            'auth_error',
            'Google Sign-In returned without a Drive access token. Use Firebase Cloud Backup or Local JSON Backup below, or retry Drive consent.'
          );
          lastRedirectNotice = driveUnavailableState.message;
        }
        if (cred?.accessToken || !wasPendingDrive) {
          lastRedirectNotice = null;
        }
        return result.user;
      }

      // User pressed browser Back from Google's 403 access_denied page before redirect completion
      if (wasPendingDrive && !getDriveAccessToken()) {
        clearPendingDriveConnectRedirect();
        const backNotice =
          'Google Drive OAuth did not complete (403 access_denied in Google Testing Mode or cancelled before returning). Firebase Cloud Backup and Local JSON Backup remain fully available.';
        setDriveOAuthUnavailable('oauth_403_access_denied', backNotice);
        lastRedirectNotice = backNotice;
      }
      return auth.currentUser;
    } catch (err: any) {
      clearPendingDriveConnectRedirect();
      const rawCode = String(err?.code || '');
      if (isOAuthVerificationBlockedError(err)) {
        setDriveOAuthUnavailable('oauth_403_access_denied', DRIVE_403_USER_MESSAGE);
        lastRedirectNotice = DRIVE_403_USER_MESSAGE;
      } else if (rawCode === 'auth/missing-initial-state' || rawCode === 'auth/redirect-cancelled-by-user') {
        const msg =
          rawCode === 'auth/missing-initial-state'
            ? 'Google Drive OAuth redirect state was blocked by browser storage privacy settings. Open directly in Chrome/Safari or use Firebase Cloud Backup & Local JSON Backup.'
            : 'Google Drive OAuth consent was cancelled. Firebase Cloud Backup and Local JSON Backup remain ready.';
        if (wasPendingDrive) {
          setDriveOAuthUnavailable('redirect_cancelled', msg);
        }
        lastRedirectNotice = msg;
      } else if (!isPopupBlockedError(err)) {
        if (rawCode !== 'auth/no-auth-event' && rawCode !== 'auth/null-user') {
          const msg = err?.message || rawCode || 'Google OAuth redirect failed.';
          if (wasPendingDrive) {
            setDriveOAuthUnavailable('auth_error', `Google Drive OAuth unavailable (${msg}). Use Firebase Cloud Backup or Local JSON Backup.`);
          }
          console.warn('[Firebase Auth] Redirect result skipped:', rawCode || err?.message);
        }
      }
      return auth.currentUser;
    }
  })();
  return redirectPromise;
}

// Automatically resolve any pending signInWithRedirect result on app startup
export const redirectResultReady = resolveFirebaseRedirectResult();

let anonAuthAttemptedFailed = false;
let anonAuthHardBlocked = false;
let lastAnonAuthError: string | null = null;

export function getLastCloudAuthError(): string | null {
  return lastAnonAuthError;
}

export function resetCloudAuthRetryState(): void {
  if (!anonAuthHardBlocked) {
    anonAuthAttemptedFailed = false;
  }
  lastAnonAuthError = null;
}

export async function waitForAuthReady(timeoutMs = 3500): Promise<User | null> {
  await authPersistenceReady;
  if (auth.currentUser) return auth.currentUser;
  try {
    if (typeof auth.authStateReady === 'function') {
      await Promise.race([
        auth.authStateReady(),
        new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
      ]);
      return auth.currentUser;
    }
  } catch {
    // Fallback to single onAuthStateChanged tick below
  }
  return await new Promise<User | null>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        unsub();
        resolve(auth.currentUser);
      }
    }, timeoutMs);
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        unsub();
        resolve(user);
      }
    });
  });
}

export async function ensureCloudSession(forceRetry = false): Promise<User | null> {
  await waitForAuthReady();
  await redirectResultReady;
  if (auth.currentUser) {
    anonAuthAttemptedFailed = false;
    lastAnonAuthError = null;
    return auth.currentUser;
  }
  if (forceRetry && !anonAuthHardBlocked) {
    anonAuthAttemptedFailed = false;
  }
  if (anonAuthAttemptedFailed) return null;
  try {
    const res = await signInAnonymously(auth);
    anonAuthAttemptedFailed = false;
    lastAnonAuthError = null;
    return res.user;
  } catch (err: any) {
    const code = String(err?.code || '');
    lastAnonAuthError = code || (err instanceof Error ? err.message : String(err));
    if (
      code.includes('admin-restricted-operation') ||
      code.includes('operation-not-allowed') ||
      code.includes('unauthorized-domain')
    ) {
      anonAuthHardBlocked = true;
      anonAuthAttemptedFailed = true;
    }
    return null;
  }
}

export async function signInWithEmailAndPasswordFallback(email: string, password: string): Promise<User> {
  await authPersistenceReady;
  const cleanEmail = email.trim();
  if (!cleanEmail || !password) {
    throw new Error('Email and password are required for fallback sign-in.');
  }
  const res = await signInWithEmailAndPassword(auth, cleanEmail, password);
  lastRedirectNotice = null;
  lastAnonAuthError = null;
  return res.user;
}

export async function signInWithGooglePopup(forceAccountPicker = false): Promise<User> {
  await authPersistenceReady;
  const redirectedUser = await redirectResultReady;
  if (!forceAccountPicker && redirectedUser && !redirectedUser.isAnonymous) {
    return redirectedUser;
  }
  if (!forceAccountPicker && auth.currentUser && !auth.currentUser.isAnonymous) {
    return auth.currentUser;
  }

  // Standard GoogleAuthProvider (openid, email, profile ONLY — avoids Drive 403 testing-mode block).
  // Always prefer signInWithPopup first because AI Studio & custom domains allowlist the JS origin
  // for popups without requiring redirect-URI updates.
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const result = await signInWithPopup(auth, provider);
    lastRedirectNotice = null;
    lastAnonAuthError = null;
    return result.user;
  } catch (popupErr: any) {
    const code = String(popupErr?.code || '');
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Google Sign-In popup was closed before finishing. Click "Sign In to Cloud" again to complete sign-in.');
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        `Domain "${typeof window !== 'undefined' ? window.location.hostname : ''}" is not authorized in Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains.`
      );
    }
    if (isOAuthVerificationBlockedError(popupErr)) {
      throw new Error(
        'Google OAuth Testing Mode blocked access (Error 403). Add your email as a Test User in Google Cloud Console or publish the OAuth Consent Screen.'
      );
    }

    // Only fall back to redirect when browser strictly blocked the popup outside an iframe
    if (isPopupBlockedError(popupErr) && !isEmbeddedIframe()) {
      try {
        await signInWithRedirect(auth, provider);
        return await new Promise<User>((resolve, reject) => {
          setTimeout(() => {
            if (auth.currentUser && !auth.currentUser.isAnonymous) {
              resolve(auth.currentUser);
              return;
            }
            reject(new Error('Redirecting to Google Sign-In... Complete sign-in and return.'));
          }, 4000);
        });
      } catch (redirectErr: any) {
        throw redirectErr;
      }
    }

    throw popupErr;
  }
}

export async function signInWithGoogleRedirect(forceAccountPicker = false): Promise<User> {
  return signInWithGooglePopup(forceAccountPicker);
}

export async function connectGoogleDriveWithOAuth(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  await authPersistenceReady;
  await redirectResultReady;
  const existingToken = getDriveAccessToken();
  if (auth.currentUser && existingToken) {
    clearDriveOAuthUnavailable();
    return { user: auth.currentUser, accessToken: existingToken };
  }

  const driveProvider = new GoogleAuthProvider();
  driveProvider.addScope('https://www.googleapis.com/auth/drive.file');
  const customParams: Record<string, string> = {
    prompt: auth.currentUser?.email && !auth.currentUser.isAnonymous ? 'consent' : 'consent select_account',
  };
  if (auth.currentUser?.email && !auth.currentUser.isAnonymous) {
    customParams.login_hint = auth.currentUser.email;
  }
  driveProvider.setCustomParameters(customParams);

  // Prefer signInWithPopup first so Drive token is captured immediately without redirect state loss
  try {
    const popupRes = await signInWithPopup(auth, driveProvider);
    const cred = GoogleAuthProvider.credentialFromResult(popupRes);
    if (cred?.accessToken) {
      setDriveAccessToken(cred.accessToken);
      clearPendingDriveConnectRedirect();
      clearDriveOAuthUnavailable();
      return { user: popupRes.user, accessToken: cred.accessToken };
    }
    throw new Error('Google Sign-In completed without a Drive access token. Grant Google Drive permission and retry.');
  } catch (popupErr: any) {
    if (isOAuthVerificationBlockedError(popupErr)) {
      setDriveOAuthUnavailable('oauth_403_access_denied', DRIVE_403_USER_MESSAGE);
      throw new Error(DRIVE_403_USER_MESSAGE);
    }
    if (!isPopupBlockedError(popupErr)) {
      const errMsg = popupErr?.message || 'Google Drive OAuth connection failed.';
      setDriveOAuthUnavailable('auth_error', `${errMsg} Firebase Cloud Backup and Local JSON Backup remain available.`);
      throw popupErr;
    }
  }

  if (isEmbeddedIframe()) {
    const iframeMsg =
      'Google Drive OAuth popup was blocked inside the embedded preview. Allow popups or open this ERP URL directly in Chrome/Safari to connect Drive, or use Firebase Cloud Backup & Local JSON Backup right here.';
    setDriveOAuthUnavailable('iframe_blocked', iframeMsg);
    throw new Error(iframeMsg);
  }

  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(PENDING_DRIVE_OAUTH_KEY, '1');
    }
  } catch {
    // Ignore storage error
  }
  try {
    await signInWithRedirect(auth, driveProvider);
    return await new Promise<{ user: User; accessToken: string | null }>((resolve, reject) => {
      setTimeout(() => {
        const freshToken = getDriveAccessToken();
        if (auth.currentUser && freshToken) {
          clearPendingDriveConnectRedirect();
          clearDriveOAuthUnavailable();
          resolve({ user: auth.currentUser, accessToken: freshToken });
          return;
        }
        reject(new Error('Redirecting to Google Drive OAuth... Complete permission approval to return.'));
      }, 4000);
    });
  } catch (err: any) {
    clearPendingDriveConnectRedirect();
    if (isOAuthVerificationBlockedError(err)) {
      setDriveOAuthUnavailable('oauth_403_access_denied', DRIVE_403_USER_MESSAGE);
      throw new Error(DRIVE_403_USER_MESSAGE);
    }
    const errMsg = err?.message || 'Google Drive OAuth connection failed.';
    setDriveOAuthUnavailable('auth_error', `${errMsg} Firebase Cloud Backup and Local JSON Backup remain available.`);
    throw err;
  }
}

export async function signOutFirebase(): Promise<void> {
  clearDriveAccessToken();
  clearPendingDriveConnectRedirect();
  clearDriveOAuthUnavailable();
  await signOut(auth);
}

export function onFirebaseAuthChange(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export type CloudLoadErrorCategory =
  | 'quota_exceeded'
  | 'permission_denied'
  | 'auth_required'
  | 'missing_branch'
  | 'offline_network'
  | 'unknown';

export interface CloudLoadDiagnostic {
  category: CloudLoadErrorCategory;
  title: string;
  message: string;
  detail: string;
  collection?: string;
  timestamp: string;
  upgradeUrl?: string;
  canRetry: boolean;
  canManualRestore: boolean;
  requiresAuth?: boolean;
}

export function getFirestoreQuotaUpgradeUrl(): string {
  const dbSegment = configuredDbId || '(default)';
  return `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${dbSegment}/data?openUpgradeDialog=true`;
}

const QUOTA_COOLDOWN_STORAGE_KEY = 'my_shop_erp_firestore_quota_cooldown_v1';
const DEFAULT_QUOTA_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes persistent cooldown across reloads
let quotaCooldownUntilMs = 0;
let quotaCooldownReason = '';
const quotaCircuitListeners = new Set<(open: boolean) => void>();

/**
 * Returns true when running inside automated Vitest / Node test suites so CI
 * and local `npm test` runs NEVER consume live production Firestore reads.
 */
export function isAutomatedTestRuntime(): boolean {
  try {
    return Boolean(
      typeof process !== 'undefined' &&
        process?.env &&
        (process.env.VITEST === 'true' ||
          Boolean(process.env.VITEST_WORKER_ID) ||
          process.env.NODE_ENV === 'test')
    );
  } catch {
    return false;
  }
}

/**
 * Returns YYYY-MM-DD in America/Los_Angeles (US Pacific), which is the exact
 * timezone where Firebase Firestore resets daily free-tier read quotas
 * (Midnight Pacific = 11:00 AM Qatar Time).
 */
export function getFirestoreQuotaPacificDayKey(timestampMs: number = Date.now()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(timestampMs));
  } catch {
    return new Date(timestampMs).toISOString().slice(0, 10);
  }
}

function readPersistedQuotaCooldown(): { until: number; reason: string } {
  try {
    if (typeof localStorage === 'undefined') return { until: 0, reason: '' };
    const raw = localStorage.getItem(QUOTA_COOLDOWN_STORAGE_KEY);
    if (!raw) return { until: 0, reason: '' };
    const parsed = JSON.parse(raw) as { until?: number; reason?: string; pacificDay?: string };
    const until = Number(parsed?.until || 0);
    const currentPacificDay = getFirestoreQuotaPacificDayKey(Date.now());
    // Auto-clear persisted cooldown immediately once Firebase's daily Midnight Pacific reset passes
    if (
      !Number.isFinite(until) ||
      until <= Date.now() ||
      (parsed?.pacificDay && parsed.pacificDay !== currentPacificDay)
    ) {
      localStorage.removeItem(QUOTA_COOLDOWN_STORAGE_KEY);
      return { until: 0, reason: '' };
    }
    return { until, reason: String(parsed?.reason || '') };
  } catch {
    return { until: 0, reason: '' };
  }
}

export function getFirestoreQuotaCooldownUntil(): number {
  const now = Date.now();
  if (quotaCooldownUntilMs > now) return quotaCooldownUntilMs;
  const persisted = readPersistedQuotaCooldown();
  quotaCooldownUntilMs = persisted.until;
  if (persisted.reason) quotaCooldownReason = persisted.reason;
  return quotaCooldownUntilMs > now ? quotaCooldownUntilMs : 0;
}

export function isFirestoreQuotaCircuitOpen(): boolean {
  return getFirestoreQuotaCooldownUntil() > Date.now();
}

export function tripFirestoreQuotaCircuit(
  reason = 'resource-exhausted: Quota exceeded',
  cooldownMs = DEFAULT_QUOTA_COOLDOWN_MS
): void {
  const safeDuration = Math.max(1_000, Number(cooldownMs) || DEFAULT_QUOTA_COOLDOWN_MS);
  const wasOpen = isFirestoreQuotaCircuitOpen();
  const nextUntil = Date.now() + safeDuration;
  quotaCooldownUntilMs = Math.max(quotaCooldownUntilMs, nextUntil);
  quotaCooldownReason = reason || quotaCooldownReason || 'resource-exhausted: Quota exceeded';
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        QUOTA_COOLDOWN_STORAGE_KEY,
        JSON.stringify({
          until: quotaCooldownUntilMs,
          reason: quotaCooldownReason,
          pacificDay: getFirestoreQuotaPacificDayKey(Date.now()),
        })
      );
    }
  } catch {
    // Ignore storage quota errors
  }
  if (!wasOpen) {
    quotaCircuitListeners.forEach((fn) => {
      try {
        fn(true);
      } catch {
        // Never allow listener errors to disrupt circuit tripping
      }
    });
  }
}

export function clearFirestoreQuotaCircuit(): void {
  const wasOpen = isFirestoreQuotaCircuitOpen() || quotaCooldownUntilMs > 0;
  quotaCooldownUntilMs = 0;
  quotaCooldownReason = '';
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(QUOTA_COOLDOWN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
  if (wasOpen) {
    quotaCircuitListeners.forEach((fn) => {
      try {
        fn(false);
      } catch {
        // Ignore listener errors
      }
    });
  }
}

export function onQuotaCircuitChange(listener: (open: boolean) => void): () => void {
  quotaCircuitListeners.add(listener);
  return () => {
    quotaCircuitListeners.delete(listener);
  };
}

export function classifyFirestoreFailure(
  error: unknown,
  context?: {
    collection?: string;
    isOnline?: boolean;
    hasAuthUser?: boolean;
  }
): CloudLoadDiagnostic {
  const rawCode = String((error as any)?.code || '').toLowerCase();
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
      ? error
      : String((error as any)?.message || error || '');
  const combined = `${rawCode} ${rawMessage}`.toLowerCase();
  const colSuffix = context?.collection ? ` (${context.collection})` : '';
  const nowIso = new Date().toISOString();

  // 1. Quota / Read-Write Limit Reached
  if (
    combined.includes('resource-exhausted') ||
    combined.includes('resource_exhausted') ||
    combined.includes('quota exceeded') ||
    combined.includes('quota_exceeded') ||
    combined.includes('daily limit') ||
    combined.includes('too many requests') ||
    combined.includes('429')
  ) {
    const isDailyFreeQuota =
      combined.includes('free daily') || combined.includes('per day') || combined.includes('daily limit');
    tripFirestoreQuotaCircuit(
      rawMessage || 'resource-exhausted: Quota exceeded',
      isDailyFreeQuota ? 60 * 60 * 1000 : DEFAULT_QUOTA_COOLDOWN_MS
    );
    return {
      category: 'quota_exceeded',
      title: 'Firestore Quota Limit Reached',
      message:
        'Cloud data could not be loaded because the Firebase Firestore daily read/write quota has been exceeded. Your existing cloud data and backups are completely safe and untouched. Daily quota resets automatically at 11:00 AM Qatar Time (Midnight US Pacific), or you can safely use local offline data / JSON backup.',
      detail: rawMessage || 'resource-exhausted: Quota exceeded',
      collection: context?.collection,
      timestamp: nowIso,
      upgradeUrl: getFirestoreQuotaUpgradeUrl(),
      canRetry: true,
      canManualRestore: true,
      requiresAuth: false,
    };
  }

  // 2. Offline / Network Unreachable
  if (
    context?.isOnline === false ||
    combined.includes('the client is offline') ||
    combined.includes('client is offline') ||
    combined.includes('unavailable') ||
    combined.includes('network-request-failed') ||
    combined.includes('failed to fetch') ||
    combined.includes('err_internet_disconnected') ||
    combined.includes('deadline-exceeded') ||
    combined.includes('could not reach cloud firestore')
  ) {
    return {
      category: 'offline_network',
      title: 'Network / Offline Connection Issue',
      message: `Unable to reach Cloud Firestore${colSuffix}. Check internet/firewall connectivity and retry, or load a local JSON backup safely without overwriting cloud records.`,
      detail: rawMessage || 'Network offline or Firestore backend unreachable',
      collection: context?.collection,
      timestamp: nowIso,
      canRetry: true,
      canManualRestore: true,
      requiresAuth: false,
    };
  }

  // 3. Authentication Required / Anonymous Auth Restricted on Fresh Browser
  if (
    context?.hasAuthUser === false ||
    combined.includes('admin-restricted-operation') ||
    combined.includes('operation-not-allowed') ||
    combined.includes('unauthenticated') ||
    combined.includes('auth_required') ||
    combined.includes('authentication required')
  ) {
    return {
      category: 'auth_required',
      title: 'Cloud Sign-In Required on This Device',
      message:
        'Click "Sign In to Cloud" below to connect this browser with Google Sign-In once. Once signed in, Admin and all dynamic branches stay connected automatically—or load a local JSON backup safely.',
      detail: rawMessage || 'No active Firebase authentication session',
      collection: context?.collection,
      timestamp: nowIso,
      canRetry: true,
      canManualRestore: true,
      requiresAuth: true,
    };
  }

  // 4. Permission Rules / Branch Scope Rejection
  if (
    combined.includes('permission-denied') ||
    combined.includes('permission_denied') ||
    combined.includes('missing or insufficient permissions') ||
    combined.includes('insufficient permissions')
  ) {
    return {
      category: 'permission_denied',
      title: 'Firestore Permission / Branch Scope Blocked',
      message: `Cloud read was blocked by Firestore security rules${colSuffix}. Verify that your account has an active branch assignment and cloud session, then retry—or load a local JSON backup safely.`,
      detail: rawMessage || 'permission-denied: Missing or insufficient permissions',
      collection: context?.collection,
      timestamp: nowIso,
      canRetry: true,
      canManualRestore: true,
      requiresAuth: true,
    };
  }

  // 5. Generic / Unknown Cloud Error (never vague "Data fail")
  return {
    category: 'unknown',
    title: 'Cloud Data Load Error',
    message: `Could not complete cloud sync${colSuffix}. Your existing Firestore data and backups remain untouched. Retry cloud sync or restore from a local JSON backup.`,
    detail: rawMessage || 'Unexpected Firestore connection error',
    collection: context?.collection,
    timestamp: nowIso,
    canRetry: true,
    canManualRestore: true,
    requiresAuth: false,
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Validation of connection after auth persistence settles (prevents spurious pre-auth permission errors)
export async function verifyCloudConnection(): Promise<{
  connected: boolean;
  authenticated: boolean;
  email: string | null;
  error?: string;
  diagnostic?: CloudLoadDiagnostic;
}> {
  await authPersistenceReady;
  await redirectResultReady;
  const onlineNow =
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true;
  if (!onlineNow) {
    const diag = classifyFirestoreFailure(new Error('the client is offline'), {
      collection: 'settings/general',
      isOnline: false,
      hasAuthUser: Boolean(auth.currentUser),
    });
    return {
      connected: false,
      authenticated: Boolean(auth.currentUser),
      email: auth.currentUser?.email || null,
      error: diag.message,
      diagnostic: diag,
    };
  }
  if (!auth.currentUser) {
    await ensureCloudSession().catch(() => null);
  }
  if (!auth.currentUser) {
    const authErr = getLastCloudAuthError();
    const diag = classifyFirestoreFailure(
      new Error(authErr || 'Authentication required to verify Firestore connection.'),
      {
        collection: 'auth',
        isOnline: onlineNow,
        hasAuthUser: false,
      }
    );
    return {
      connected: false,
      authenticated: false,
      email: null,
      error: diag.message,
      diagnostic: diag,
    };
  }
  if (isFirestoreQuotaCircuitOpen()) {
    const diag: CloudLoadDiagnostic = {
      category: 'quota_exceeded',
      title: 'Firestore Quota Limit Reached',
      message:
        'Cloud reads are paused briefly because the Firebase Firestore daily read/write quota was exceeded. Your existing cloud data and backups are completely safe and untouched. Click Retry Cloud Sync to test again or safely use local offline data.',
      detail: quotaCooldownReason || 'resource-exhausted: Quota cooldown active',
      collection: 'settings/general',
      timestamp: new Date().toISOString(),
      upgradeUrl: getFirestoreQuotaUpgradeUrl(),
      canRetry: true,
      canManualRestore: true,
      requiresAuth: false,
    };
    return {
      connected: false,
      authenticated: Boolean(auth.currentUser),
      email: auth.currentUser?.email || null,
      error: diag.message,
      diagnostic: diag,
    };
  }
  try {
    await setFirestoreNetworkEnabled(true);
    await getDocFromServer(doc(db, 'settings', 'general'));
    clearFirestoreQuotaCircuit();
    return {
      connected: true,
      authenticated: true,
      email: auth.currentUser.email || null,
    };
  } catch (error: any) {
    const diag = classifyFirestoreFailure(error, {
      collection: 'settings/general',
      isOnline: onlineNow,
      hasAuthUser: Boolean(auth.currentUser),
    });
    return {
      connected: false,
      authenticated: Boolean(auth.currentUser),
      email: auth.currentUser?.email || null,
      error: diag.message,
      diagnostic: diag,
    };
  }
}

export async function testConnection() {
  try {
    if (isAutomatedTestRuntime()) return;
    await authPersistenceReady;
    if (!auth.currentUser || isFirestoreQuotaCircuitOpen()) return;
    await getDoc(doc(db, 'settings', 'general'));
  } catch (error) {
    classifyFirestoreFailure(error, { collection: 'settings/general' });
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firebase client appears offline, will retry when network reconnects.');
    }
  }
}
