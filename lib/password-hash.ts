import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';

const SCRYPT_PREFIX = 'scrypt';
const SCRYPT_KEY_LEN = 64;
const SCRYPT_SALT_BYTES = 16;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };

export const MIN_PASSWORD_LENGTH = 8;

function deriveScryptKey(password: string, saltHex: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      password,
      Buffer.from(saltHex, 'hex'),
      SCRYPT_KEY_LEN,
      SCRYPT_OPTIONS,
      (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey);
      },
    );
  });
}

export function isSupportedPasswordHash(storedHash: string | null | undefined): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== SCRYPT_PREFIX) return false;
  return /^[0-9a-f]{32}$/i.test(parts[1]) && /^[0-9a-f]{128}$/i.test(parts[2]);
}

export async function hashPassword(plain: string): Promise<string> {
  if (typeof plain !== 'string' || plain.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Lozinka mora imati najmanje ${MIN_PASSWORD_LENGTH} karaktera.`);
  }
  const saltHex = randomBytes(SCRYPT_SALT_BYTES).toString('hex');
  const derived = await deriveScryptKey(plain, saltHex);
  return `${SCRYPT_PREFIX}$${saltHex}$${derived.toString('hex')}`;
}

export async function verifyPassword(
  plain: string,
  storedHash: string | null | undefined,
): Promise<boolean> {
  if (!plain || !isSupportedPasswordHash(storedHash)) return false;
  const [, saltHex, expectedHex] = (storedHash as string).split('$');
  try {
    const derived = await deriveScryptKey(plain, saltHex);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expectedBuf.length) return false;
    return timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}
