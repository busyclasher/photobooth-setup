import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { deflateSync } from 'node:zlib';

const port = Number(process.env.PORT || 8765);
const printer = process.env.BOOTH_PRINTER;
const width = Number(process.env.BOOTH_PRINT_DOTS || 576);
const allowedHeights = [624, 1200];
if (!Number.isInteger(width) || width < 320 || width > 640 || width % 8) {
  throw new Error("BOOTH_PRINT_DOTS must be a multiple of 8 between 320 and 640.");
}
const pickupSite = process.env.BOOTH_PICKUP_SITE || 'https://photobooth-setup.vercel.app';
const host = '127.0.0.1';
const origin = `http://${host}:${port}`;
const routes = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/booth.js': ['booth.js', 'text/javascript; charset=utf-8'],
  '/receipt.js': ['receipt.js', 'text/javascript; charset=utf-8'],
  '/sample-portraits.webp': ['sample-portraits.webp', 'image/webp'],
  '/callbridge-logo.png': ['callbridge-logo.png', 'image/png'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/note.css': ['note.css', 'text/css; charset=utf-8'],
  '/pickup.css': ['pickup.css', 'text/css; charset=utf-8'],
  '/vendor/uqr/uqr.mjs': ['vendor/uqr/uqr.mjs', 'text/javascript; charset=utf-8'],
  ...Object.fromEntries(['note-session', 'note-pull', 'note-art', 'messages', 'hands', 'hands-worker', 'phone-pickup', 'locker']
    .map(name => [`/${name}.js`, [`${name}.js`, 'text/javascript; charset=utf-8']])),
  ...Object.fromEntries([
    ['vision_bundle.mjs', 'text/javascript; charset=utf-8'],
    ['vision_wasm_module_internal.js', 'text/javascript; charset=utf-8'],
    ['vision_wasm_module_internal.wasm', 'application/wasm'],
    ['hand_landmarker.task', 'application/octet-stream'],
  ].map(([name, type]) => [`/vendor/mediapipe/${name}`, [`vendor/mediapipe/${name}`, type]])),
};

function makePrintPage(raster, height) {
  const mmToPoints = 72 / 25.4;
  const paperWidth = 80 * mmToPoints;
  const imageWidth = width / 8 * mmToPoints;
  const pageHeight = height / 8 * mmToPoints;
  const imageLeft = (paperWidth - imageWidth) / 2;
  const compressed = deflateSync(raster);
  const command = `q ${imageWidth} 0 0 ${pageHeight} ${imageLeft} 0 cm /Receipt Do Q\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${paperWidth} ${pageHeight}] /Resources << /XObject << /Receipt 4 0 R >> >> /Contents 5 0 R >>`,
    Buffer.concat([
      Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`),
      compressed,
      Buffer.from('\nendstream'),
    ]),
    `<< /Length ${Buffer.byteLength(command)} >>\nstream\n${command}endstream`,
  ];

  const chunks = [Buffer.from('%PDF-1.4\n')];
  const offsets = [];
  let position = chunks[0].length;
  for (const [index, object] of objects.entries()) {
    const chunk = Buffer.concat([
      Buffer.from(`${index + 1} 0 obj\n`),
      Buffer.from(object),
      Buffer.from('\nendobj\n'),
    ]);
    offsets.push(position);
    chunks.push(chunk);
    position += chunk.length;
  }
  const entries = offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  chunks.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${position}\n%%EOF\n`));
  return Buffer.concat(chunks);
}

function queuePrint(page, height) {
  return new Promise((resolve, reject) => {
    const args = ['-d', printer, '-t', 'Photo booth receipt', '-o', 'job-sheets=none', '-o', 'print-scaling=none'];
    const media = height === 624 ? process.env.BOOTH_SHORT_MEDIA : process.env.BOOTH_MEDIA;
    if (media) args.push('-o', `media=${media}`);
    const processHandle = spawn('/usr/bin/lp', args, { timeout: 10000 });
    let output = '';
    processHandle.stdout.on('data', chunk => { output += chunk; });
    processHandle.stderr.on('data', chunk => { output += chunk; });
    processHandle.stdin.on('error', () => {});
    processHandle.on('error', reject);
    processHandle.on('close', code => {
      if (code === 0) resolve();
      else reject(new Error(output.trim() || 'Print queue unavailable. Check the printer before retrying.'));
    });
    processHandle.stdin.end(page);
  });
}

const server = createServer(async (request, response) => {
  const json = (status, payload) => {
    response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(payload));
  };
  if (request.headers.host !== `${host}:${port}`) return json(403, { error: 'Use the local booth address.' });
  if (request.method === 'GET' && request.url === '/settings') return json(200, { directPrint: Boolean(printer), width, height: 1200, pickupSite });
  if (request.method === 'POST' && request.url === '/print') {
    if (request.headers.origin !== origin) return json(403, { error: 'Print requests must come from the booth.' });
    if (!printer) return json(503, { error: 'The booth printer is not configured.' });
    const expectedSize = Number(request.headers['content-length']);
    const height = expectedSize * 8 / width;
    if (request.headers['content-type'] !== 'application/octet-stream' || !allowedHeights.includes(height)) {
      return json(400, { error: 'Invalid receipt raster.' });
    }
    try {
      const chunks = [];
      let bytes = 0;
      for await (const chunk of request) {
        bytes += chunk.length;
        if (bytes > expectedSize) break;
        chunks.push(chunk);
      }
      if (bytes !== expectedSize) return json(400, { error: 'Incomplete receipt raster.' });
      await queuePrint(makePrintPage(Buffer.concat(chunks), height), height);
      return json(200, { queued: true });
    } catch (error) {
      return json(502, { error: error.message });
    }
  }
  if (request.method !== 'GET' || !Object.hasOwn(routes, request.url)) return json(404, { error: 'Page not found.' });
  const [file, contentType] = routes[request.url];
  try {
    const content = await readFile(new URL(`./public/${file}`, import.meta.url));
    response.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
    response.end(content);
  } catch {
    json(500, { error: 'Could not load the booth page.' });
  }
});
server.requestTimeout = 15000;
server.listen(port, host, () => console.log(`Photo booth running at ${origin}`));
