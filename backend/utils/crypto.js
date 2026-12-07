import crypto from 'crypto';

const PREFIX = 'enc:v1:';
const ALGORITHM = 'aes-256-gcm';

let warnedFallback = false;

const getEncryptionKey = () => {
  const rawKey = process.env.TOKEN_ENCRYPTION_KEY;
  if (!rawKey) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('TOKEN_ENCRYPTION_KEY must be set in production');
    }
    if (!warnedFallback) {
      warnedFallback = true;
      console.warn(
        '[Security Warning] TOKEN_ENCRYPTION_KEY is not set; deriving a development key from JWT_ACCESS_SECRET.'
      );
    }
    const fallbackSeed = process.env.JWT_ACCESS_SECRET || 'dev-insecure-fallback-key';
    return crypto.createHash('sha256').update(fallbackSeed).digest();
  }

  // Accept 64-char hex key directly, or derive a 32-byte key via SHA-256
  if (/^[0-9a-fA-F]{64}$/.test(rawKey)) {
    return Buffer.from(rawKey, 'hex');
  }
  return crypto.createHash('sha256').update(rawKey).digest();
};

export const isEncryptedToken = (value) =>
  typeof value === 'string' && value.startsWith(PREFIX);

/**
 * Encrypts a sensitive token using AES-256-GCM.
 */
export const encryptToken = (plaintext) => {
  if (!plaintext) return plaintext;
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
};

/**
 * Decrypts a token encrypted with encryptToken().
 * Legacy unencrypted values are returned as-is for backward compatibility.
 */
export const decryptToken = (storedValue) => {
  if (!storedValue) return storedValue;
  if (!isEncryptedToken(storedValue)) {
    return storedValue;
  }

  const parts = storedValue.slice(PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted token format');
  }

  const [ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(dataB64, 'base64');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
};
