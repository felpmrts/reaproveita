import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { isSupabaseConfigured } from '@/lib/supabase/server';
import type { PublicUser } from '@/types/user';

export const SESSION_MAX_AGE = 60 * 60 * 24 * 7;
const localSession = globalThis as typeof globalThis & { reaproveitaAdminSessionKey?: Buffer };

function sessionKey() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (isSupabaseConfigured()) return process.env.SUPABASE_SERVICE_ROLE_KEY;
  return (localSession.reaproveitaAdminSessionKey ??= randomBytes(32));
}

function signAdminSession(id: string, expiresAt: number) {
  const key = sessionKey();
  if (!key) throw new Error('Configure SESSION_SECRET para sessões administrativas.');
  return createHmac('sha256', key)
    .update(JSON.stringify(['reaproveita-admin-session-v1', id, expiresAt]))
    .digest();
}

export function serializeSession(user: Pick<PublicUser, 'id' | 'email' | 'role'>) {
  if (user.role !== 'ADMIN') return JSON.stringify(user);
  const expiresAt = Date.now() + SESSION_MAX_AGE * 1000;
  const signature = signAdminSession(user.id, expiresAt).toString('hex');
  return JSON.stringify({ ...user, adminProof: { expiresAt, signature } });
}

export function hasValidAdminSession(id: string, proof: unknown): boolean {
  if (!proof || typeof proof !== 'object') return false;
  const { expiresAt, signature } = proof as Record<string, unknown>;
  if (typeof expiresAt !== 'number' || !Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()
    || typeof signature !== 'string' || !/^[a-f0-9]{64}$/.test(signature)) {
    return false;
  }

  return timingSafeEqual(signAdminSession(id, expiresAt), Buffer.from(signature, 'hex'));
}
