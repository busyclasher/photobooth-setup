export const SHEET = { width: 576, tall: 1200, short: 624 };
const mono = 'Menlo, "Courier New", monospace';
const serif = 'Georgia, serif';
const sans = 'Arial, sans-serif';

function rule(ctx, x, y, width, dash = []) {
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + width, y);
  ctx.stroke();
  ctx.setLineDash([]);
}

function text(ctx, label, x, y, maxWidth, font, align = 'center') {
  ctx.textAlign = align;
  ctx.font = font;
  ctx.fillText(label, x, y, maxWidth);
}

function stamp(ctx, { x, y, w, h }) {
  ctx.setLineDash([2, 6]);
  ctx.lineWidth = 3;
  ctx.strokeRect(x - 7, y - 7, w + 14, h + 14);
  ctx.setLineDash([]);
}

function film(ctx, { x, y, w, h }, index) {
  ctx.strokeRect(x - 33, y - 5, w + 66, h + 10);
  for (const side of [x - 24, x + w + 12]) {
    for (let notch = 7; notch < h - 12; notch += 25) {
      ctx.fillRect(side, y + notch, 11, 8);
    }
  }
  text(ctx, String(index + 1).padStart(2, '0'), x + w - 4, y + h + 13, 25, `9px ${mono}`, 'right');
}

function ticket(ctx, { x, y, w, h }, index) {
  ctx.setLineDash([1, 4]);
  ctx.strokeRect(x - 16, y - 5, w + 32, h + 10);
  ctx.setLineDash([]);
  text(ctx, String(index + 1), x - 23, y + h / 2 + 4, 15, `bold 13px ${mono}`);
}

function proof(ctx, { x, y, w, h }, index) {
  rule(ctx, x, y + h + 5, w);
  text(ctx, `NO. ${index + 1}`, x + w, y + h + 17, 64, `11px ${mono}`, 'right');
}

function column(ctx, { x, y, w, h }, index) {
  ctx.strokeRect(x - 1, y - 1, w + 2, h + 2);
  text(ctx, `FIG. ${index + 1}`, x, y + h + 14, 64, `small-caps 11px ${serif}`, 'left');
}

function contact(ctx, { x, y, w, h }, index) {
  ctx.strokeRect(x - 2, y - 2, w + 4, h + 4);
  text(ctx, String(index + 1).padStart(2, '0'), x, y + h + 17, 25, `11px ${mono}`, 'left');
}

export const templates = [
  { id: 'stamp', name: 'Postage Stamp', font: `italic bold 43px ${serif}`, margin: 76, gap: 19, border: stamp },
  { id: 'film', name: 'Classic Film', font: `bold 35px ${mono}`, margin: 89, gap: 19, border: film },
  { id: 'ticket', name: 'Event Ticket', font: `900 43px ${sans}`, margin: 87, gap: 18, border: ticket },
  { id: 'proof', name: 'Studio Proof', font: `32px ${serif}`, margin: 104, gap: 29, border: proof },
  { id: 'news', name: 'Newspaper Column', font: `900 47px ${serif}`, margin: 74, gap: 24, border: column },
  { id: 'contact', name: 'Contact Sheet', font: `bold 34px ${mono}`, margin: 36, gap: 25, border: contact, columns: 2 },
];

export function receiptHeight(frame) {
  return frame?.columns === 2 ? SHEET.short : SHEET.tall;
}

export function dither(ctx, x, y, width, height, contrast) {
  const pixels = ctx.getImageData(x, y, width, height);
  const row = width + 2;
  const errors = new Float32Array(row * 2);
  for (let j = 0; j < height; j++) {
    const current = (j % 2) * row;
    const next = row - current;
    errors.fill(0, next, next + row);
    for (let i = 0; i < width; i++) {
      const pixel = (j * width + i) * 4;
      const gray = pixels.data[pixel] * .2126 + pixels.data[pixel + 1] * .7152 + pixels.data[pixel + 2] * .0722;
      const adjusted = Math.max(0, Math.min(255, (gray - 128) * contrast + 134));
      const index = i + 1;
      const corrected = adjusted + errors[current + index];
      const shade = corrected < 128 ? 0 : 255;
      pixels.data.fill(shade, pixel, pixel + 3);
      const error = (corrected - shade) / 16;
      errors[current + index + 1] += error * 7;
      errors[next + index - 1] += error * 3;
      errors[next + index] += error * 5;
      errors[next + index + 1] += error;
    }
  }
  ctx.putImageData(pixels, x, y);
}

export function layoutPanels(frame, height) {
  const columns = frame.columns || 1;
  const rows = 4 / columns;
  const top = columns === 2 ? 132 : 125;
  const gap = frame.gap;
  const gutter = 26;
  const maxW = (SHEET.width - frame.margin * 2 - gutter * (columns - 1)) / columns;
  const maxH = (height - top - 74 - gap * (rows - 1)) / rows;
  const w = Math.min(maxW, maxH * 1.6);
  const h = w / 1.6;
  const left = (SHEET.width - columns * w - (columns - 1) * gutter) / 2;
  const space = height - top - 66 - (rows * h + (rows - 1) * gap);
  const start = top + Math.max(0, space / 2);
  return Array.from({ length: 4 }, (_, index) => ({
    x: left + (index % columns) * (w + gutter),
    y: start + Math.floor(index / columns) * (h + gap),
    w,
    h,
  }));
}

function header(ctx, frame, event, date) {
  if (frame.id === 'news') {
    rule(ctx, 27, 20, 522);
    rule(ctx, 27, 68, 522);
    rule(ctx, 27, 72, 522);
  } else if (frame.id === 'ticket') {
    rule(ctx, 27, 20, 522, [2, 5]);
    rule(ctx, 27, 71, 522, [2, 5]);
  } else if (frame.id === 'proof') {
    rule(ctx, 106, 25, 364);
  } else if (frame.id === 'contact') {
    ctx.strokeRect(28, 24, 520, 81);
  }

  text(ctx, event, 288, 59, frame.id === 'stamp' ? 398 : 500, frame.font);
  text(ctx, date, 288, 93, 410, `17px ${mono}`);

  if (frame.id === 'stamp') {
    ctx.save();
    ctx.translate(518, 76);
    ctx.rotate(-0.22);
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, 2 * Math.PI);
    ctx.stroke();
    text(ctx, 'PHOTO', 0, -1, 43, `9px ${mono}`);
    text(ctx, 'POST', 0, 11, 43, `9px ${mono}`);
    ctx.restore();
    for (let i = 0; i < 3; i++) rule(ctx, 467, 73 + i * 5, 20);
  }
}

export function renderReceipt(canvas, { frame, photos, event, footer, date, width, height, thermal = false, contrast = 1.1, calibration = false }) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: thermal });
  const scale = width / SHEET.width;
  const logicalHeight = height / scale;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#000';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1.5;
  const areas = [];

  function photo(image, { x, y, w, h }) {
    if (!image) return;
    const left = Math.round(x * scale);
    const top = Math.round(y * scale);
    const right = Math.round((x + w) * scale);
    const bottom = Math.round((y + h) * scale);
    ctx.save();
    ctx.resetTransform();
    if (!thermal) ctx.filter = 'grayscale(1)';
    ctx.drawImage(image, left, top, right - left, bottom - top);
    ctx.restore();
    if (thermal) areas.push([left, top, right - left, bottom - top]);
  }

  if (calibration) {
    ctx.strokeRect(5, 5, 566, logicalHeight - 10);
    text(ctx, 'Print calibration', 288, 53, 510, `bold 36px ${serif}`);
    text(ctx, '80 mm paper', 288, 84, 500, `17px ${mono}`);
    for (let i = 0; i < 8; i++) {
      const shade = Math.round(255 * i / 7);
      ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
      ctx.fillRect(48 + i * 60, 112, 60, 52);
    }
    if (thermal) areas.push([Math.round(48 * scale), Math.round(112 * scale), Math.round(480 * scale), Math.round(52 * scale)]);
    ctx.fillStyle = '#000';
    photo(photos[0], { x: 56, y: 202, w: 464, h: 290 });
  } else {
    header(ctx, frame, event, date);
    layoutPanels(frame, logicalHeight).forEach((panel, index) => {
      frame.border(ctx, panel, index);
      photo(photos[index], panel);
    });
  }

  rule(ctx, 28, logicalHeight - 51, 520, calibration ? [] : [2, 5]);
  text(ctx, calibration ? 'End of test' : footer, 288, logicalHeight - 23, 510, `17px ${mono}`);
  for (const area of areas) dither(ctx, ...area, contrast);
}

export function packRaster(canvas) {
  const { width, height } = canvas;
  const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  const raster = new Uint8Array(width * height / 8);
  for (let pixel = 0; pixel < pixels.length / 4; pixel++) {
    if (pixels[pixel * 4] >= 128) raster[pixel >> 3] |= 128 >> (pixel % 8);
  }
  return raster;
}
