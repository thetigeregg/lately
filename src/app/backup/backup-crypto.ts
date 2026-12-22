/**
 * A backup file: JSON whose `data` is the snapshot, encrypted with AES-256-GCM
 * under a key derived from the password. Everything else in it is needed to
 * open it and isn't secret. See docs/ARCHITECTURE.md → Backup.
 */
interface BackupFile {
  format: typeof FORMAT;
  version: number;
  createdAt: string;
  iterations: number;
  salt: string;
  iv: string;
  data: string;
}

const FORMAT = 'lately-backup';
/** 2 added groups, which an older app would lose. */
const VERSION = 2;
/** Makes guessing passwords slow (OWASP's figure for PBKDF2 with SHA-256). */
const ITERATIONS = 600_000;
/** Refuses a tampered file that would keep the phone busy for minutes. */
const MAX_ITERATIONS = 10_000_000;

/** A problem with the file or password, worded for the person restoring. */
export class BackupError extends Error {
  override readonly name = 'BackupError';
}

export async function encryptBackup(
  content: string,
  password: string,
  createdAt: string
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, ITERATIONS);
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(createdAt) },
    key,
    new TextEncoder().encode(content)
  );
  const file: BackupFile = {
    format: FORMAT,
    version: VERSION,
    createdAt,
    iterations: ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(data)),
  };
  return JSON.stringify(file);
}

export async function decryptBackup(
  text: string,
  password: string
): Promise<{ content: string; createdAt: string }> {
  const file = parseFile(text);
  const key = await deriveKey(password, fromBase64(file.salt), file.iterations);
  try {
    const content = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64(file.iv),
        additionalData: new TextEncoder().encode(file.createdAt),
      },
      key,
      fromBase64(file.data)
    );
    return { content: new TextDecoder().decode(content), createdAt: file.createdAt };
  } catch {
    // The two look the same: decryption only says that something didn't match.
    throw new BackupError('The password is wrong, or the file is damaged.');
  }
}

function parseFile(text: string): BackupFile {
  let file: Partial<BackupFile> | null = null;
  try {
    file = JSON.parse(text) as Partial<BackupFile> | null;
  } catch {
    // Reported below.
  }
  if (file?.format !== FORMAT) {
    throw new BackupError("This isn't a Lately backup.");
  }
  const { version, createdAt, iterations, salt, iv, data } = file;
  if (typeof version === 'number' && version > VERSION) {
    throw new BackupError('This backup is from a newer version of Lately. Update the app first.');
  }
  if (
    typeof createdAt !== 'string' ||
    typeof iterations !== 'number' ||
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > MAX_ITERATIONS ||
    ![salt, iv, data].every((value) => typeof value === 'string' && isBase64(value))
  ) {
    throw new BackupError('This backup file is damaged.');
  }
  return file as BackupFile;
}

async function deriveKey(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number
): Promise<CryptoKey> {
  // The same characters can be typed as different bytes on another device.
  const bytes = new TextEncoder().encode(password.normalize('NFC'));
  const material = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function isBase64(text: string): boolean {
  return text.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(text);
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
}
