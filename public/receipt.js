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

// Shrink a long label to fit, then balance it over two lines before it gets too small to read.
function fitText(ctx, label, x, y, maxWidth, font, { align = 'center', twoLine = 21, drop = 0 } = {}) {
  const size = Number(font.match(/(\d+)px/)[1]);
  const sized = value => font.replace(/\d+px/, `${value}px`);
  ctx.font = font;
  const width = ctx.measureText(label).width;
  const oneLine = Math.floor(size * Math.min(1, maxWidth / width));
  if (oneLine >= Math.max(size * .62, Math.min(size, 15))) return text(ctx, label, x, y, maxWidth, sized(oneLine), align);

  const breaks = [...label.matchAll(/\s+/g)].map(match => match.index).filter(Boolean);
  if (!breaks.length) breaks.push(Math.ceil(label.length / 2));
  const widest = lines => Math.max(...lines.map(line => ctx.measureText(line).width));
  const lines = breaks.map(at => [label.slice(0, at).trim(), label.slice(at).trim()])
    .reduce((best, next) => widest(next) < widest(best) ? next : best);
  const small = Math.floor(Math.min(twoLine, size * maxWidth / widest(lines)));
  const middle = y + drop - size * .35 + small * .35;
  text(ctx, lines[0], x, middle - small * .56, maxWidth, sized(small), align);
  text(ctx, lines[1], x, middle + small * .56, maxWidth, sized(small), align);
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

function ledger(ctx, { x, y, w, h }, index) {
  rule(ctx, x - 42, y - 3, w + 49, [3, 4]);
  rule(ctx, x - 42, y + h + 4, w + 49, [3, 4]);
  text(ctx, String(index + 1).padStart(2, '0'), x - 25, y + h / 2 + 7, 30, `bold 15px ${mono}`);
}

function darkroom(ctx, { x, y, w, h }, index) {
  ctx.strokeRect(x - 4, y - 4, w + 8, h + 8);
  const left = x + 6;
  rule(ctx, left, y + h + 10, 15);
  text(ctx, `NEG ${index + 1}`, x + w, y + h + 17, 62, `italic 12px ${serif}`, 'right');
}

function gala(ctx, { x, y, w, h }, index) {
  ctx.strokeRect(x - 9, y - 5, w + 18, h + 10);
  rule(ctx, x - 18, y + h / 2, 8);
  rule(ctx, x + w + 10, y + h / 2, 8);
  text(ctx, ['I', 'II', 'III', 'IV'][index], x - 24, y + 13, 20, `italic 12px ${serif}`, 'right');
}

function dateCard(ctx, { x, y, w, h }, index) {
  rule(ctx, x, y - 4, w);
  rule(ctx, x, y + h + 5, w, [1, 3]);
  text(ctx, `#${index + 1}`, x + w, y + h + 17, 24, `bold 12px ${sans}`, 'right');
}

function outline(ctx, { x, y, w, h }, offset, radius) {
  ctx.beginPath();
  ctx.roundRect(x - offset, y - offset, w + offset * 2, h + offset * 2, radius);
  ctx.stroke();
}

function conversation(ctx, panels, accent) {
  const w = 48;
  const h = 38;
  const r = 13;
  panels.forEach((panel, index) => {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    outline(ctx, panel, 5, 18);

    // Draw the marker with its tail on the left, then mirror it for photos on the right.
    const onRight = index % 2 === 0;
    ctx.save();
    ctx.translate(onRight ? panel.x + panel.w + 23 : panel.x - 23, panel.y + panel.h - h - 8);
    ctx.scale(onRight ? 1 : -1, 1);
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.arcTo(w, 0, w, h, r);
    ctx.arcTo(w, h, 0, h, r);
    ctx.lineTo(r, h);
    ctx.lineTo(-7, h + 5);
    ctx.lineTo(0, h - r);
    ctx.arcTo(0, 0, r, 0, r);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    const center = onRight ? panel.x + panel.w + 23 + w / 2 : panel.x - 23 - w / 2;
    text(ctx, String(index + 1), center, panel.y + panel.h - 20, w, `bold 20px ${sans}`);
  });
}

function bridge(ctx, panels, accent) {
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  panels.forEach(panel => outline(ctx, panel, 5, 17));

  const left = panels[0].x;
  const right = panels[1].x + panels[1].w;
  const rowEnd = panels[0].y + panels[0].h;
  const deck = (rowEnd + panels[2].y) / 2 + 16;
  const rise = 34;
  const span = (right - left) / 4;
  const towers = [left + span, right - span];
  // Height of the cable above the deck: full at each tower, low at midspan and both banks.
  const cable = x => {
    const fromTower = Math.min(...towers.map(tower => Math.abs(x - tower))) / span;
    return 4 + (rise - 4) * (1 - Math.min(1, fromTower)) ** 2;
  };
  rule(ctx, left, deck, right - left);
  ctx.beginPath();
  for (let x = left; x <= right; x += 2) ctx.lineTo(x, deck - cable(x));
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let step = 1; step < 32; step++) {
    const x = left + step * span / 8;
    ctx.moveTo(x, deck - cable(x));
    ctx.lineTo(x, deck);
  }
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (const tower of towers) {
    ctx.moveTo(tower, deck - rise - 3);
    ctx.lineTo(tower, deck + 7);
  }
  ctx.stroke();
}

function signal(ctx, panels, accent) {
  const levels = [3, 5, 4, 8, 13, 9, 18, 26, 15, 9, 20, 34, 24, 12, 17, 29, 38, 27, 14, 22, 32, 19, 10, 16, 25, 14, 7, 11, 6, 4, 5, 3];
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  levels.forEach((level, index) => {
    const x = 288 + (index - (levels.length - 1) / 2) * 11;
    ctx.moveTo(x, 30 - level * .42);
    ctx.lineTo(x, 30 + level * .42);
  });
  ctx.stroke();
  ctx.lineCap = 'butt';
  panels.forEach((panel, index) => {
    ctx.lineWidth = 2;
    outline(ctx, panel, 5, 5);
    text(ctx, `${index + 1}/4`, panel.x - 17, panel.y + panel.h, 40, `bold 16px ${sans}`, 'right');
  });
}

// Sets the message as large as it fits on up to three even lines.
function messageLines(ctx, message, width, height) {
  const wrap = limit => message.split(' ').reduce((lines, word) => {
    const next = `${lines.at(-1)} ${word}`.trim();
    if (ctx.measureText(next).width > limit && lines.at(-1)) lines.push(word); else lines[lines.length - 1] = next;
    return lines;
  }, ['']);
  const widest = lines => Math.max(...lines.map(line => ctx.measureText(line).width));
  for (let size = 62; size > 12; size -= 1) {
    ctx.font = `bold ${size}px ${sans}`;
    let lines = wrap(width);
    if (lines.length > 3 || lines.length * size * 1.13 > height || widest(lines) > width) continue;
    for (let limit = width; limit > width * .4; limit -= 6) {
      const even = wrap(limit);
      if (even.length > lines.length || widest(even) > limit) break;
      lines = even;
    }
    return { lines, size };
  }
  return { lines: [message], size: 12 };
}

function messageStrip(ctx, panels, accent, message) {
  const top = panels[1].y + panels[1].h + 15;
  const bottom = panels[2].y - 15;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  // Two torn edges, with the message between them.
  for (const [edge, tooth] of [[top, 7], [bottom, -7]]) {
    ctx.beginPath();
    for (let x = 28; x <= 548; x += 13) ctx.lineTo(x, edge + ((x - 28) / 13 % 2 ? tooth : 0));
    ctx.stroke();
  }
  const { lines, size } = messageLines(ctx, message, 478, bottom - top - 32);
  const middle = (top + bottom) / 2 + size * .35;
  lines.forEach((line, i) => text(ctx, line, 288, middle + (i - (lines.length - 1) / 2) * size * 1.13, 478, `bold ${size}px ${sans}`));

  ['Sealed', 'Pulled', 'Opened', 'Kept'].forEach((label, index) => {
    const panel = panels[index];
    const onRight = index % 2 === 0;
    const x = onRight ? panel.x + panel.w + 16 : panel.x - 16;
    text(ctx, label, x, panel.y + panel.h - 8, 110, `bold 21px ${sans}`, onRight ? 'left' : 'right');
  });
}

export const templates = [
  { id: 'stamp', name: 'Postage Stamp', category: 'strips', description: 'Perforated edges and a circular postmark.', paperHeight: SHEET.tall, font: `italic bold 43px ${serif}`, margin: 76, gap: 19, border: stamp },
  { id: 'film', name: 'Classic Film', category: 'strips', description: 'Four numbered exposures between sprocket holes.', paperHeight: SHEET.tall, font: `bold 35px ${mono}`, margin: 89, gap: 19, border: film },
  { id: 'ticket', name: 'Event Ticket', category: 'event', description: 'Bold event type and dotted ticket borders.', paperHeight: SHEET.tall, font: `900 43px ${sans}`, margin: 87, gap: 18, border: ticket },
  { id: 'proof', name: 'Studio Proof', category: 'strips', description: 'Wide margins with discreet proof numbers.', paperHeight: SHEET.tall, font: `32px ${serif}`, margin: 104, gap: 29, border: proof },
  { id: 'news', name: 'Newspaper Column', category: 'strips', description: 'A newspaper masthead and four numbered figures.', paperHeight: SHEET.tall, font: `900 47px ${serif}`, margin: 74, gap: 24, border: column },
  { id: 'contact', name: 'Contact Sheet', category: 'grids', description: 'Four frames in a compact two-by-two grid.', paperHeight: SHEET.short, font: `bold 34px ${mono}`, margin: 36, gap: 25, border: contact, columns: 2 },
  { id: 'ledger', name: 'Postal Ledger', category: 'strips', description: 'Numbered entries and fine ledger rules.', paperHeight: SHEET.tall, font: `bold 38px ${mono}`, margin: 96, gap: 22, border: ledger },
  { id: 'darkroom', name: 'Darkroom Notes', category: 'grids', description: 'A short grid with negative numbers and darkroom markings.', paperHeight: SHEET.short, font: `italic bold 38px ${serif}`, margin: 45, gap: 31, border: darkroom, columns: 2 },
  { id: 'gala', name: 'Gala Program', category: 'event', description: 'An evening-program title and Roman-numeral panels.', paperHeight: SHEET.tall, font: `italic bold 46px ${serif}`, margin: 96, gap: 23, border: gala },
  { id: 'date', name: 'Date Card', category: 'event', description: 'A date-first headline above a compact four-photo grid.', paperHeight: SHEET.short, font: `bold 40px ${sans}`, margin: 37, gap: 28, border: dateCard, columns: 2 },
  {
    id: 'conversation', name: 'Conversation Strip', category: 'event', description: 'Four portraits that take turns, each with a speech-bubble marker.',
    paperHeight: SHEET.tall, font: `bold 40px ${sans}`, margin: 90, gap: 24, top: 110, bottom: 70, radius: 13, stagger: 30, decorate: conversation,
    title: { x: 58, y: 55, width: 485, align: 'left', twoLine: 27 }, dateLine: 90,
  },
  {
    id: 'bridge', name: 'Across the Bridge', category: 'event', description: 'A compact two-by-two grid joined by a fine bridge line.',
    paperHeight: SHEET.short, font: `bold 38px ${sans}`, margin: 22, gap: 76, gutter: 22, top: 102, bottom: 62, radius: 12, columns: 2, decorate: bridge,
    title: { x: 288, y: 51, width: 520, align: 'center', twoLine: 26 }, dateLine: 84,
  },
  {
    id: 'signal', name: 'Signal & Studio', category: 'event', description: 'A studio portrait strip beneath a quiet waveform.',
    paperHeight: SHEET.tall, font: `bold 34px ${sans}`, margin: 88, gap: 22, top: 140, bottom: 70, decorate: signal,
    title: { x: 288, y: 92, width: 510, align: 'center', twoLine: 23 }, dateLine: 122,
  },
];
// Only offered in "Message for you" sessions, so it is kept apart from the frames an operator can enable.
export const messageFrame = {
  id: 'message', name: 'Message Strip', category: 'event', description: 'Your message, printed between the pull and the reaction.',
  paperHeight: SHEET.tall, font: `bold 30px ${sans}`, margin: 60, gap: 16, top: 92, bottom: 66, band: 190, stagger: 62, radius: 12, decorate: messageStrip,
  title: { x: 288, y: 46, width: 510, align: 'center', twoLine: 21 }, dateLine: 75,
};
export const callBridgeFrames = ['conversation', 'bridge', 'signal'];
const violet = '#8a70fe';

export function receiptHeight(frame) {
  return frame?.paperHeight ?? SHEET.tall;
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

// Thermal heads print only black or white, so remove the gray edges on type and rules.
function threshold(ctx, width, height) {
  const pixels = ctx.getImageData(0, 0, width, height);
  const { data } = pixels;
  for (let pixel = 0; pixel < data.length; pixel += 4) data.fill(data[pixel] < 128 ? 0 : 255, pixel, pixel + 3);
  ctx.putImageData(pixels, 0, 0);
}

export function layoutPanels(frame, height) {
  const columns = frame.columns || 1;
  const rows = 4 / columns;
  const top = frame.top ?? (columns === 2 ? 132 : 125);
  const gap = frame.gap;
  const gutter = frame.gutter ?? 26;
  const maxW = (SHEET.width - frame.margin * 2 - gutter * (columns - 1)) / columns;
  // A band of type can take the place of the middle gap.
  const band = frame.band ? frame.band - gap : 0;
  const maxH = (height - top - (frame.bottom ?? 74) - gap * (rows - 1) - band) / rows;
  const w = Math.min(maxW, maxH * 1.6);
  const h = w / 1.6;
  const left = (SHEET.width - columns * w - (columns - 1) * gutter) / 2;
  const space = height - top - (frame.bottom ?? 66) - (rows * h + (rows - 1) * gap + band);
  const start = top + Math.max(0, space / 2);
  return Array.from({ length: 4 }, (_, index) => ({
    x: left + (index % columns) * (w + gutter) + (frame.stagger ?? 0) * (index % 2 ? 1 : -1),
    y: start + Math.floor(index / columns) * (h + gap) + (index >= 2 ? band : 0),
    w,
    h,
  }));
}

function header(ctx, frame, event, date) {
  if (frame.title) {
    const { x, y, width, align, twoLine } = frame.title;
    fitText(ctx, event, x, y, width, frame.font, { align, twoLine });
    text(ctx, date, x, frame.dateLine, width, `18px ${sans}`, align);
    return;
  }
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

  if (frame.id === 'gala') {
    rule(ctx, 106, 20, 364);
    rule(ctx, 153, 24, 270);
    rule(ctx, 106, 70, 364);
  } else if (frame.id === 'ledger' || frame.id === 'darkroom') {
    rule(ctx, 32, 104, 512, frame.id === 'ledger' ? [4, 5] : []);
  } else if (frame.id === 'date') {
    rule(ctx, 33, 74, 510);
  }

  const dateFirst = frame.id === 'date';
  fitText(ctx, dateFirst ? date : event, 288, 59, frame.id === 'stamp' ? 398 : 500, frame.font);
  fitText(ctx, dateFirst ? event : date, 288, 93, dateFirst ? 510 : 410, `17px ${mono}`, { twoLine: 15, drop: dateFirst ? 6 : 0 });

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

export function renderReceipt(canvas, { frame, photos, event, footer, date, message = '', width, height, thermal = false, contrast = 1.1, calibration = false }) {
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
  const accent = thermal ? '#000' : violet;

  function photo(image, { x, y, w, h }, radius = 0) {
    if (!image) return;
    const left = Math.round(x * scale);
    const top = Math.round(y * scale);
    const right = Math.round((x + w) * scale);
    const bottom = Math.round((y + h) * scale);
    ctx.save();
    ctx.resetTransform();
    if (radius) {
      ctx.beginPath();
      ctx.roundRect(left, top, right - left, bottom - top, radius * scale);
      ctx.clip();
    }
    if (thermal) {
      // Dither off-page so rounded corners stay clean white.
      const plate = Object.assign(document.createElement('canvas'), { width: right - left, height: bottom - top });
      const plateCtx = plate.getContext('2d', { willReadFrequently: true });
      plateCtx.drawImage(image, 0, 0, plate.width, plate.height);
      dither(plateCtx, 0, 0, plate.width, plate.height, contrast);
      ctx.drawImage(plate, left, top);
    } else {
      ctx.filter = 'grayscale(1)';
      ctx.drawImage(image, left, top, right - left, bottom - top);
    }
    ctx.restore();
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
    const panels = layoutPanels(frame, logicalHeight);
    panels.forEach((panel, index) => {
      frame.border?.(ctx, panel, index);
      photo(photos[index], panel, frame.radius);
    });
    if (frame.decorate) {
      ctx.save();
      frame.decorate(ctx, panels, accent, message);
      ctx.restore();
    }
  }

  const branded = !calibration && frame.decorate;
  ctx.strokeStyle = branded ? accent : '#000';
  rule(ctx, 28, logicalHeight - 51, 520, calibration || branded ? [] : [2, 5]);
  fitText(ctx, calibration ? 'End of test' : footer, 288, logicalHeight - 23, 510, `17px ${branded ? sans : mono}`, { twoLine: 15 });
  for (const area of areas) dither(ctx, ...area, contrast);
  if (thermal) threshold(ctx, width, height);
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
