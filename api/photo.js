// Holds locked photos for phone pickup. The booth encrypts each one first and the key stays in the QR code,
// so nothing stored here can be opened without that code.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { del, get, put } from '@vercel/blob';

const maxBytes = 4_000_000;
const linkLasts = 24 * 60 * 60 * 1000;
const path = id => `pickup/${id}`;
const digest = text => createHash('sha256').update(text).digest();

// The booth on the Mac runs at a local address and uploads from there.
function headers(request) {
  const origin = request.headers.get('origin') || '';
  return {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
    ...(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) && {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'POST',
    }),
  };
}

function allowed(request) {
  const code = process.env.PICKUP_CODE;
  const given = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  return Boolean(code) && timingSafeEqual(digest(given), digest(code));
}

export function OPTIONS(request) {
  return new Response(null, { status: 204, headers: headers(request) });
}

// An empty upload only checks the code, which is how Operator settings confirms it.
export async function POST(request) {
  const reply = (status, body) => Response.json(body, { status, headers: headers(request) });
  if (!allowed(request)) return reply(401, { error: 'That pickup code isn’t right.' });
  if (Number(request.headers.get('content-length')) > maxBytes) return reply(413, { error: 'The photo is too large.' });
  const body = Buffer.from(await request.arrayBuffer());
  if (!body.length) return reply(200, { ready: true });
  if (body.length > maxBytes) return reply(413, { error: 'The photo is too large.' });
  const id = randomBytes(16).toString('base64url');
  try {
    await put(path(id), body, { access: 'private', contentType: 'application/octet-stream', ttlDays: 1 });
  } catch (error) {
    console.error('Upload failed:', error.message);
    return reply(502, { error: 'The photo couldn’t be saved.' });
  }
  return reply(201, { id });
}

export async function GET(request) {
  const id = new URL(request.url, 'http://localhost').searchParams.get('id') || '';
  const gone = () => Response.json({ error: 'This link has expired.' }, { status: 404, headers: headers(request) });
  if (!/^[\w-]{22}$/.test(id)) return gone();
  try {
    const file = await get(path(id), { access: 'private' });
    if (file?.statusCode !== 200) return gone();
    if (Date.now() - new Date(file.blob.uploadedAt).getTime() > linkLasts) {
      await file.stream.cancel();
      await del(path(id));
      return gone();
    }
    return new Response(file.stream, { headers: { ...headers(request), 'Content-Type': 'application/octet-stream' } });
  } catch (error) {
    console.error('Pickup failed:', error.message);
    return Response.json({ error: 'The photo couldn’t be loaded.' }, { status: 502, headers: headers(request) });
  }
}
