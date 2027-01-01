// Locks a photo in the browser before it is uploaded, and opens it again on the guest's phone.
// File layout: 12-byte nonce, then AES-GCM of [2-byte details length, details as JSON, JPEG].
const nonceBytes = 12;

const toText = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const toBytes = text => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));

export async function lock(photo, details) {
  const key = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(nonceBytes));
  const info = new TextEncoder().encode(JSON.stringify(details));
  const plain = await new Blob([new Uint8Array([info.length >> 8, info.length & 255]), info, photo]).arrayBuffer();
  const secret = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  const locked = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, secret, plain);
  return { key: toText(key), file: new Blob([iv, locked], { type: 'application/octet-stream' }) };
}

export async function unlock(buffer, key) {
  const bytes = new Uint8Array(buffer);
  const secret = await crypto.subtle.importKey('raw', toBytes(key), 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.subarray(0, nonceBytes) }, secret, bytes.subarray(nonceBytes),
  ));
  const start = 2 + plain[0] * 256 + plain[1];
  return {
    details: JSON.parse(new TextDecoder().decode(plain.subarray(2, start))),
    photo: new Blob([plain.subarray(start)], { type: 'image/jpeg' }),
  };
}
