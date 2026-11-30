import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';

/**
 * Gera hash seguro da senha usando scrypt com salt aleatório de 16 bytes.
 */
export function hashPassword(plainPassword: string): string {
  const salt = randomBytes(16).toString('hex');
  const derivedKey = scryptSync(plainPassword, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

/**
 * Verifica uma senha em texto plano contra um hash armazenado de forma resistente a timing attacks.
 */
export function verifyPassword(plainPassword: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const keyBuffer = Buffer.from(key, 'hex');
  const derivedBuffer = scryptSync(plainPassword, salt, 64);
  if (keyBuffer.length !== derivedBuffer.length) return false;
  return timingSafeEqual(keyBuffer, derivedBuffer);
}
