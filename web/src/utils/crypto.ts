const STORAGE_SECRET_KEY = 'aruu_device_aes_v1';

async function getAesKey(): Promise<CryptoKey> {
  let rawHex = localStorage.getItem(STORAGE_SECRET_KEY);
  if (!rawHex || rawHex.length !== 64) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    rawHex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(STORAGE_SECRET_KEY, rawHex);
  }
  const keyBytes = new Uint8Array(
    rawHex.match(/.{1,2}/g)!.map((byte) => parseInt(byte, 16))
  );
  return crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export async function encryptApiKey(plainKey: string): Promise<string> {
  if (!plainKey.trim()) return '';
  const key = await getAesKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plainKey.trim());
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  const combined = new Uint8Array(iv.length + cipher.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(cipher), iv.length);
  return btoa(String.fromCharCode(...combined));
}

export async function decryptApiKey(cipherBase64: string): Promise<string> {
  if (!cipherBase64) return '';
  try {
    const key = await getAesKey();
    const bin = atob(cipherBase64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const iv = bytes.slice(0, 12);
    const payload = bytes.slice(12);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, payload);
    return new TextDecoder().decode(plain);
  } catch {
    return '';
  }
}

export function maskApiKey(plainKey: string): string {
  const trimmed = plainKey.trim();
  if (!trimmed) return 'Not set';
  if (trimmed.length <= 6) return '••••••';
  return `${trimmed.slice(0, 3)}••••${trimmed.slice(-4)}`;
}
