/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Secondary Firebase App Instance & Secure Admin Password Verification Service.
 *
 * CRITICAL SESSION SAFETY:
 * - Creating or resetting a staff member's Firebase Auth account ALWAYS uses an
 *   isolated Secondary Firebase App Instance (`initializeApp` -> `getAuth` ->
 *   operation -> `signOut` -> `deleteApp`) so the currently logged-in Admin is
 *   NEVER signed out or switched to the employee's session.
 * - Admin password confirmation verifies:
 *   1. Persistent rate-limiting & lockout (5 attempts -> 60s lockout).
 *   2. Strict role verification (Admin / SuperAdmin only).
 *   3. Firebase Auth `reauthenticateWithCredential` when the active Firebase user
 *      has an email/password provider.
 *   4. Current logged-in Admin's credential check (never exposes password hashes).
 */
import { initializeApp, deleteApp, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  EmailAuthProvider,
  reauthenticateWithCredential,
} from 'firebase/auth';
import { auth, resolvedFirebaseConfig as firebaseConfig } from '../firebase';
import { EmployeeUser } from '../types/erp';
import {
  checkAdminConfirmLockout,
  isAdminRole,
  isSuperAdmin,
  recordAdminConfirmAttempt,
  verifySecret,
} from './security';

export interface SecondaryAuthProvisionResult {
  provisioned: boolean;
  uid?: string;
  skippedReason?: string;
  error?: string;
}

/**
 * Provisions a staff member's Firebase Email/Password account using an isolated
 * Secondary Firebase App Instance so the active Admin Firebase session is NEVER touched.
 */
export async function provisionStaffAuthSecondaryApp(
  email: string | undefined,
  passwordPlain: string | undefined
): Promise<SecondaryAuthProvisionResult> {
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanPassword = (passwordPlain || '').trim();

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { provisioned: false, skippedReason: 'No valid email address provided for Firebase Auth.' };
  }
  if (cleanPassword.length < 6) {
    return {
      provisioned: false,
      skippedReason: 'Firebase Auth requires at least 6 characters; staff app-level encrypted password saved.',
    };
  }

  const secondaryAppName = `secondary-staff-admin-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  let secondaryApp: FirebaseApp | null = null;
  try {
    secondaryApp = initializeApp(firebaseConfig, secondaryAppName);
    const secondaryAuth = getAuth(secondaryApp);
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, cleanPassword);
    const createdUid = cred.user.uid;
    await signOut(secondaryAuth).catch(() => {});
    return { provisioned: true, uid: createdUid };
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code === 'auth/email-already-in-use') {
      return {
        provisioned: false,
        skippedReason: 'Firebase Auth account already exists for this email; linked cleanly without affecting Admin session.',
      };
    }
    return {
      provisioned: false,
      error: err?.message || 'Secondary Firebase Auth provisioning skipped.',
    };
  } finally {
    if (secondaryApp) {
      await deleteApp(secondaryApp).catch(() => {});
    }
  }
}

/**
 * Triggers a Firebase Auth password reset email via an isolated Secondary Firebase App Instance
 * so the active Admin session remains completely untouched.
 */
export async function sendStaffPasswordResetSecondaryApp(
  email: string | undefined
): Promise<{ sent: boolean; message: string }> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { sent: false, message: 'No valid email address on this employee profile.' };
  }

  const secondaryAppName = `secondary-staff-reset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  let secondaryApp: FirebaseApp | null = null;
  try {
    secondaryApp = initializeApp(firebaseConfig, secondaryAppName);
    const secondaryAuth = getAuth(secondaryApp);
    await sendPasswordResetEmail(secondaryAuth, cleanEmail);
    await signOut(secondaryAuth).catch(() => {});
    return { sent: true, message: `Password reset email dispatched to ${cleanEmail}.` };
  } catch (err: any) {
    return {
      sent: false,
      message: err?.message || 'Could not dispatch Firebase Auth password reset email.',
    };
  } finally {
    if (secondaryApp) {
      await deleteApp(secondaryApp).catch(() => {});
    }
  }
}

/**
 * Fetches trusted client IP / server rate-limit context when Express backend is available
 * (falls back gracefully to 'client-session' on static Cloudflare Pages hosting).
 */
export async function fetchAuditNetworkContext(): Promise<{ ipAddress: string; rateLimited?: boolean; retryAfterSec?: number }> {
  try {
    const token = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const resp = await fetch('/api/admin/audit-context', {
      method: 'POST',
      headers,
      body: JSON.stringify({ purpose: 'admin_sensitive_action' }),
    });
    if (resp.status === 429) {
      const data = await resp.json().catch(() => ({}));
      return {
        ipAddress: data?.ipAddress || 'rate-limited',
        rateLimited: true,
        retryAfterSec: Number(data?.retryAfterSec || 60),
      };
    }
    if (!resp.ok) return { ipAddress: 'client-session' };
    const data = await resp.json().catch(() => ({}));
    return { ipAddress: String(data?.ipAddress || 'client-session') };
  } catch {
    return { ipAddress: 'client-session' };
  }
}

export interface AdminPasswordVerifyOptions {
  currentUser: EmployeeUser;
  password: string;
  requireSuperAdmin?: boolean;
  /** Optional lookup to verify the current logged-in Admin's latest stored record */
  resolveLatestAdminRecord?: (userId: string) => EmployeeUser | undefined;
}

export interface AdminPasswordVerifyResult {
  verified: boolean;
  ipAddress: string;
  error?: string;
  locked?: boolean;
  remainingAttempts?: number;
  remainingSeconds?: number;
}

/**
 * Verifies the currently logged-in Admin's password securely before sensitive destructive
 * actions (Soft-Delete Branch / Soft-Delete Staff).
 */
export async function verifyAdminPasswordSecurely(
  options: AdminPasswordVerifyOptions
): Promise<AdminPasswordVerifyResult> {
  const { currentUser, password, requireSuperAdmin = false, resolveLatestAdminRecord } = options;

  // 1. Check lockout before any work
  const lock = checkAdminConfirmLockout();
  if (lock.locked) {
    return {
      verified: false,
      ipAddress: 'client-session',
      locked: true,
      remainingAttempts: 0,
      remainingSeconds: lock.remainingSeconds,
      error: `Too many failed confirmation attempts. Locked for ${lock.remainingSeconds}s.`,
    };
  }

  // 2. Role verification against latest active record
  const latest = resolveLatestAdminRecord ? resolveLatestAdminRecord(currentUser.id) : currentUser;
  const activeActor = latest || currentUser;
  if (!activeActor || activeActor.status !== 'active' || activeActor.isDeleted) {
    return {
      verified: false,
      ipAddress: 'client-session',
      error: 'Your admin account is inactive or archived. Re-login required.',
    };
  }
  const hasRequiredRole = requireSuperAdmin
    ? isSuperAdmin(activeActor.role)
    : isAdminRole(activeActor.role);
  if (!hasRequiredRole) {
    return {
      verified: false,
      ipAddress: 'client-session',
      error: requireSuperAdmin
        ? 'Access Denied: Only Super Admin can perform this action.'
        : 'Access Denied: Only Admin or Super Admin can perform this action.',
    };
  }

  const trimmed = (password || '').trim();
  if (!trimmed) {
    return {
      verified: false,
      ipAddress: 'client-session',
      error: 'Please enter your current Admin password to confirm.',
    };
  }

  // 3. Server rate-limit & audit IP context (best-effort; graceful on static Pages)
  const netCtx = await fetchAuditNetworkContext();
  if (netCtx.rateLimited) {
    return {
      verified: false,
      ipAddress: netCtx.ipAddress,
      locked: true,
      remainingSeconds: netCtx.retryAfterSec || 60,
      error: `Server rate limit reached. Please wait ${netCtx.retryAfterSec || 60}s and retry.`,
    };
  }

  // 4. Verify against currently logged-in Admin's encrypted ERP credential
  let verified = verifySecret(trimmed, activeActor.passwordHash, activeActor.pin);

  // 5. Also verify via Firebase Auth reauthenticateWithCredential when signed in with Email/Password
  const fbUser = auth.currentUser;
  const hasPasswordProvider = Boolean(
    fbUser &&
      !fbUser.isAnonymous &&
      fbUser.email &&
      fbUser.providerData?.some((p) => p.providerId === 'password')
  );
  if (hasPasswordProvider && fbUser?.email) {
    try {
      const credential = EmailAuthProvider.credential(fbUser.email, trimmed);
      await reauthenticateWithCredential(fbUser, credential);
      verified = true;
    } catch (reauthErr: any) {
      const code = String(reauthErr?.code || '');
      // If Firebase Auth explicitly rejects wrong password AND app password also didn't match, fail
      if (!verified && (code === 'auth/wrong-password' || code === 'auth/invalid-credential')) {
        verified = false;
      }
    }
  }

  if (!verified) {
    const attempt = recordAdminConfirmAttempt(false, 5, 60);
    return {
      verified: false,
      ipAddress: netCtx.ipAddress,
      locked: attempt.locked,
      remainingAttempts: attempt.remainingAttempts,
      remainingSeconds: attempt.remainingSeconds,
      error: attempt.locked
        ? `Invalid Admin password. Security lockout activated for ${attempt.remainingSeconds}s.`
        : `Invalid Admin password. (${attempt.remainingAttempts} attempts remaining)`,
    };
  }

  recordAdminConfirmAttempt(true, 5, 60);
  return {
    verified: true,
    ipAddress: netCtx.ipAddress,
  };
}
