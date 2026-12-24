import type { EncryptedPayload } from '../types';

const PBKDF2_ITERATIONS = 250000;
const VERIFIER_TEXT = 'COVE_VAULT_OK_V1';

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk);
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function generateSalt(): string {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  return bytesToBase64(salt);
}

export async function deriveAesKey(passphrase: string, saltBase64: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const salt = base64ToBytes(saltBase64);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false, // non-extractable key kept strictly in memory
    ['encrypt', 'decrypt']
  );
}

export async function encryptBytes(key: CryptoKey, plain: Uint8Array): Promise<EncryptedPayload> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plain as BufferSource
  );
  return {
    version: 1,
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(cipher)),
  };
}

export async function decryptBytes(key: CryptoKey, payload: EncryptedPayload): Promise<Uint8Array> {
  const iv = base64ToBytes(payload.iv);
  const data = base64ToBytes(payload.data);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    data as BufferSource
  );
  return new Uint8Array(plain);
}

export async function encryptString(key: CryptoKey, text: string): Promise<EncryptedPayload> {
  return encryptBytes(key, new TextEncoder().encode(text));
}

export async function decryptString(key: CryptoKey, payload: EncryptedPayload): Promise<string> {
  const bytes = await decryptBytes(key, payload);
  return new TextDecoder().decode(bytes);
}

export async function encryptJson<T>(key: CryptoKey, value: T): Promise<EncryptedPayload> {
  return encryptString(key, JSON.stringify(value));
}

export async function decryptJson<T>(key: CryptoKey, payload: EncryptedPayload): Promise<T> {
  const text = await decryptString(key, payload);
  return JSON.parse(text) as T;
}

export async function createVerifier(key: CryptoKey): Promise<EncryptedPayload> {
  return encryptString(key, VERIFIER_TEXT);
}

export async function verifyKey(key: CryptoKey, verifier: EncryptedPayload): Promise<boolean> {
  try {
    const out = await decryptString(key, verifier);
    return out === VERIFIER_TEXT;
  } catch {
    return false;
  }
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
