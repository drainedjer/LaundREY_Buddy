import crypto from 'node:crypto';
import type { UserRole } from '../src/types.ts';

export const SESSION_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes (NFR-05 & Section 6.7)
export const MAX_FAILED_ATTEMPTS = 5; // Account locked after 5 failed attempts (Section 6.7)

export interface SessionRecord {
  token: string;
  user_id: number;
  username: string;
  full_name: string;
  user_role: UserRole;
  last_active_at: number;
  created_at: number;
}

const sessions = new Map<string, SessionRecord>();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function createSession(user: {
  user_id: number;
  username: string;
  full_name: string;
  user_role: UserRole;
}): SessionRecord {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const record: SessionRecord = {
    token,
    user_id: user.user_id,
    username: user.username,
    full_name: user.full_name,
    user_role: user.user_role,
    last_active_at: now,
    created_at: now,
  };
  sessions.set(token, record);
  return record;
}

export function getActiveSession(token: string | undefined): SessionRecord | null {
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  const now = Date.now();
  if (now - session.last_active_at > SESSION_TIMEOUT_MS) {
    sessions.delete(token);
    return null;
  }
  session.last_active_at = now;
  return session;
}

export function revokeSession(token: string | undefined): void {
  if (!token) return;
  sessions.delete(token);
}

export function revokeUserSessions(userId: number): void {
  for (const [token, session] of sessions.entries()) {
    if (session.user_id === userId) {
      sessions.delete(token);
    }
  }
}
