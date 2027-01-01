// "Get it on my phone": locks the receipt, uploads it and shows a QR code that holds the link and its key.
import { encode } from './vendor/uqr/uqr.mjs';
import { lock } from './locker.js';

const uploadLimit = 25000;

async function send(site, code, body) {
  const response = await fetch(`${site}/api/photo`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${code}`, 'Content-Type': 'application/octet-stream' },
    body,
    signal: AbortSignal.timeout(uploadLimit),
  });
  const reply = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(reply.error || 'The upload failed.'), { status: response.status });
  return reply;
}

export const checkCode = (site, code) => send(site, code);

export async function upload({ site, code, canvas, details }) {
  const photo = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!photo) throw new Error('The photo couldn’t be prepared.');
  const { key, file } = await lock(photo, details);
  const { id } = await send(site, code, file);
  // Browsers never send the part after #, so the server that holds the photo does not see its key.
  return `${site}/pickup.html#${id}.${key}`;
}

export function drawCode(canvas, link) {
  const { size, data } = encode(link, { ecc: 'M', border: 4 });
  const scale = Math.ceil(560 / size);
  canvas.width = canvas.height = size * scale;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  data.forEach((row, y) => row.forEach((dark, x) => { if (dark) ctx.fillRect(x * scale, y * scale, scale, scale); }));
}
