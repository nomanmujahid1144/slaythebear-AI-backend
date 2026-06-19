import crypto from 'crypto';
import { promisify } from 'util';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // 96 bits for GCM
const SALT_LENGTH = 16;
const PBKDF2_ITERATIONS = process.env.NODE_ENV === 'production' ? 100000 : 1000;

const pbkdf2Async = promisify(crypto.pbkdf2);

/**
 * Derives a secure 256-bit key from the environment secret using PBKDF2.
 * Synchronous variant — retained for read/decrypt paths.
 */
function deriveKey(secret: string, salt: Buffer): Buffer {
  return crypto.pbkdf2Sync(secret, salt, PBKDF2_ITERATIONS, 32, 'sha256');
}

/**
 * Async key derivation. Runs the 100k-iteration PBKDF2 on the libuv
 * threadpool instead of blocking the main event loop. Used by the
 * write/encrypt hot path (every audit log write).
 */
function deriveKeyAsync(secret: string, salt: Buffer): Promise<Buffer> {
  return pbkdf2Async(secret, salt, PBKDF2_ITERATIONS, 32, 'sha256') as Promise<Buffer>;
}

/**
 * Resolves the symmetric secret key based on key version.
 * Checks for versioned env parameters (e.g. AUDIT_LOG_ENCRYPTION_KEY_V1)
 * and falls back gracefully to standard AUDIT_LOG_ENCRYPTION_KEY.
 */
function resolveSecret(version: string): string {
  const envVarName = `AUDIT_LOG_ENCRYPTION_KEY_${version.toUpperCase()}`;
  const versionedSecret = process.env[envVarName];
  if (versionedSecret) {
    return versionedSecret;
  }
  const baseSecret = process.env.AUDIT_LOG_ENCRYPTION_KEY;
  if (!baseSecret) {
    throw new Error(`Missing encryption key: neither ${envVarName} nor AUDIT_LOG_ENCRYPTION_KEY is set.`);
  }
  return baseSecret;
}

/**
 * Encrypts a plain JSON object, array, or string using AES-256-GCM.
 * Stamped with the active key version prefix to support transparent rotation.
 */
export function encrypt(data: unknown, secret?: string): string {
  const activeVersion = process.env.ACTIVE_AUDIT_LOG_KEY_VERSION || 'v1';
  const resolvedSecret = secret || resolveSecret(activeVersion);

  if (!resolvedSecret) {
    throw new Error('Symmetric encryption secret key is missing.');
  }

  const plainText = typeof data === 'string' ? data : JSON.stringify(data);
  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);
  const key = deriveKey(resolvedSecret, salt);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(plainText, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  const tag = cipher.getAuthTag().toString('hex');

  // Pack salt, iv, tag, and ciphertext into a single base64 string
  const packed = Buffer.from(
    JSON.stringify({
      salt: salt.toString('hex'),
      iv: iv.toString('hex'),
      tag: tag,
      ciphertext: encrypted,
    })
  ).toString('base64');

  return `${activeVersion}:${packed}`;
}

/**
 * Non-blocking variant of encrypt(). Identical packed output format and key
 * version prefix as encrypt(), so payloads remain decryptable by decrypt().
 * The expensive PBKDF2 derivation runs on the threadpool, keeping the event
 * loop free during high-throughput audit writes.
 */
export async function encryptAsync(data: unknown, secret?: string): Promise<string> {
  const activeVersion = process.env.ACTIVE_AUDIT_LOG_KEY_VERSION || 'v1';
  const resolvedSecret = secret || resolveSecret(activeVersion);

  if (!resolvedSecret) {
    throw new Error('Symmetric encryption secret key is missing.');
  }

  const plainText = typeof data === 'string' ? data : JSON.stringify(data);
  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);
  const key = await deriveKeyAsync(resolvedSecret, salt);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(plainText, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  const tag = cipher.getAuthTag().toString('hex');

  const packed = Buffer.from(
    JSON.stringify({
      salt: salt.toString('hex'),
      iv: iv.toString('hex'),
      tag: tag,
      ciphertext: encrypted,
    })
  ).toString('base64');

  return `${activeVersion}:${packed}`;
}

/**
 * Decrypts a version-prefixed packed payload back into its original parsed object or string.
 * Supports transparent backward compatibility and hot-swappable key rotation.
 */
export function decrypt(packedPayload: string, secret?: string): unknown {
  let version = 'v1';
  let packedData = packedPayload;

  // Inspect payload for key version prefix (e.g. "v2:packedPayload")
  const match = packedPayload.match(/^(v\d+):(.+)$/);
  if (match) {
    version = match[1];
    packedData = match[2];
  }

  const resolvedSecret = secret || resolveSecret(version);

  if (!resolvedSecret) {
    throw new Error('Symmetric decryption secret key is missing.');
  }

  try {
    const rawJson = Buffer.from(packedData, 'base64').toString('utf8');
    const { salt, iv, tag, ciphertext } = JSON.parse(rawJson);

    const saltBuf = Buffer.from(salt, 'hex');
    const ivBuf = Buffer.from(iv, 'hex');
    const tagBuf = Buffer.from(tag, 'hex');
    const key = deriveKey(resolvedSecret, saltBuf);

    const decipher = crypto.createDecipheriv(ALGORITHM, key, ivBuf);
    decipher.setAuthTag(tagBuf);

    let decrypted = decipher.update(ciphertext, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    try {
      return JSON.parse(decrypted);
    } catch {
      return decrypted;
    }
  } catch (err) {
    console.error(`[CRYPTO] Failed to decrypt audit payload with key version ${version}:`, err);
    return { error: 'Decryption failed. Payload might be corrupted or key version mismatched.' };
  }
}

