// Draws the folded note, the tear and the message strip. Everything is drawn in code, in the preset's own colours.
import { TIES } from './note-pull.js';

const mono = 'Menlo, "Courier New", monospace';
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const easeOut = t => 1 - (1 - clamp(t)) ** 3;
// Fixed pseudo-random numbers, so a torn edge looks the same in every frame.
const rough = seed => { const n = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); };

export function readTheme(element) {
  const style = getComputedStyle(element);
  const value = name => style.getPropertyValue(name).trim();
  const callBridge = document.documentElement.dataset.theme === 'callbridge';
  return {
    paper: callBridge ? '#ffffff' : value('--paper'),
    ink: value('--ink'),
    accent: value('--accent'),
    bright: callBridge ? value('--violet') : value('--accent'),
    tint: callBridge ? '#e4ddff' : '#eadcc7',
    display: value('--serif'),
    weight: callBridge ? 700 : 600,
    spacing: callBridge ? -0.035 : -0.02,
  };
}

function surface(width, height, ratio) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * ratio);
  canvas.height = Math.ceil(height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  return [canvas, ctx];
}

function grain(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  const count = Math.round(width * height / 42);
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = rough(i) > 0.5 ? '#0000000b' : '#ffffff30';
    ctx.fillRect(rough(i + 0.3) * width, rough(i + 0.7) * height, 1 + rough(i + 0.9) * 2.5, 0.7);
  }
  ctx.restore();
}

// Sizes for the stage. The note and strip stay in the lower part of the picture, below the guest's face.
export function measure(width, height) {
  // On a phone the picture is small, so the note and the message take up more of it.
  const compact = width < 480;
  const rest = Math.min(width * (compact ? 0.46 : 0.38), height * (compact ? 0.72 : 0.62));
  const tall = rest * 0.44;
  const strip = compact ? width * 0.9 : Math.min(width * 0.64, height * 1.12);
  const top = height * (compact ? 0.62 : 0.64);
  return {
    half: rest / 2, tall, flat: rest * 1.42,
    home: { x: width / 2, y: height * 0.79, half: rest / 2, travel: clamp(width * 0.32, 105, 330), top: height * 0.74, bottom: height * 0.82 },
    strip: { width: strip, top, height: height * 0.97 - top },
  };
}

// One flat half of the note, with its speech-bubble corners, tail, printed words and perforated inner edge.
function makeHalf(side, size, theme, ratio) {
  const width = size.flat / 2;
  const tall = size.tall;
  const tail = tall * 0.24;
  const [canvas, ctx] = surface(width, tall + tail, ratio);
  const radius = tall * 0.2;
  const left = side === 'left';
  if (!left) { ctx.translate(width, 0); ctx.scale(-1, 1); }
  // Drawn as the left half: the outer edge is at 0 and the perforation is at `width`.
  ctx.beginPath();
  ctx.moveTo(radius, 0);
  ctx.lineTo(width, 0);
  const tooth = tall / TIES;
  for (let i = 0; i < TIES; i++) {
    const y = i * tooth;
    ctx.lineTo(width, y + tooth * 0.24);
    ctx.bezierCurveTo(width - tooth * 0.38, y + tooth * 0.24, width - tooth * 0.38, y + tooth * 0.76, width, y + tooth * 0.76);
  }
  ctx.lineTo(width, tall);
  if (left) {
    ctx.lineTo(radius * 2.5, tall);
    ctx.quadraticCurveTo(radius * 1.5, tall + tail * 0.5, radius * 0.5, tall + tail);
    ctx.quadraticCurveTo(radius * 0.75, tall + tail * 0.35, radius * 0.5, tall * 0.97);
    ctx.quadraticCurveTo(0, tall * 0.93, 0, tall - radius);
  } else {
    ctx.lineTo(radius, tall);
    ctx.quadraticCurveTo(0, tall, 0, tall - radius);
  }
  ctx.lineTo(0, radius);
  ctx.quadraticCurveTo(0, 0, radius, 0);
  ctx.closePath();
  ctx.fillStyle = theme.paper;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = theme.bright;
  ctx.fillRect(0, 0, width * 0.13, tall + tail);
  ctx.restore();
  // A notch to pinch, pointing the way to pull.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(2, tall * 0.026);
  ctx.lineCap = ctx.lineJoin = 'round';
  const tip = width * 0.045;
  const arm = tall * 0.055;
  ctx.beginPath();
  ctx.moveTo(tip + arm, tall / 2 - arm);
  ctx.lineTo(tip, tall / 2);
  ctx.lineTo(tip + arm, tall / 2 + arm);
  ctx.stroke();

  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = theme.accent;
  ctx.textBaseline = 'middle';
  ctx.textAlign = left ? 'right' : 'left';
  const gap = tall * 0.13;
  let type = tall * 0.4;
  const setType = () => { ctx.font = `${theme.weight} ${type}px ${theme.display}`; ctx.letterSpacing = `${type * theme.spacing}px`; };
  setType();
  const word = left ? 'For' : 'you';
  const room = width * 0.87 - gap * 1.8;
  if (ctx.measureText(word).width > room) { type *= room / ctx.measureText(word).width; setType(); }
  ctx.fillText(word, left ? width - gap : gap, tall * 0.52);
  grain(ctx, width, tall + tail);
  return canvas;
}

function wrap(ctx, text, width) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
  }
  return [...lines, line];
}

// The message, set as large as it fits on up to three even lines.
function makeStrip(message, size, theme, ratio) {
  const { width, height } = size.strip;
  const [canvas, ctx] = surface(width, height, ratio);
  const tooth = width / Math.round(width / 13);
  const depth = 6;
  ctx.beginPath();
  ctx.moveTo(0, depth);
  for (let x = 0; x < width - 1; x += tooth) { ctx.lineTo(x + tooth / 2, 0); ctx.lineTo(x + tooth, depth); }
  ctx.lineTo(width, height - depth);
  for (let x = width; x > 1; x -= tooth) { ctx.lineTo(x - tooth / 2, height); ctx.lineTo(x - tooth, height - depth); }
  ctx.closePath();
  ctx.fillStyle = theme.paper;
  ctx.fill();

  // A short strip has no room for the heading, so the message gets all of it.
  const headed = height > 110;
  const label = headed ? clamp(height * 0.075, 11, 17) : 4;
  const ruleAt = headed ? depth + label * 2.5 : depth;
  ctx.fillStyle = theme.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (headed) {
    ctx.font = `600 ${label}px ${mono}`;
    ctx.fillText('For you', width / 2, depth + label * 1.35);
    ctx.strokeStyle = theme.bright;
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(width * 0.06, ruleAt);
    ctx.lineTo(width * 0.94, ruleAt);
    ctx.stroke();
  }

  const room = { width: width * 0.88, height: height - ruleAt - depth - label * 1.4 };
  let type = Math.min(width * 0.125, room.height * 0.5);
  let lines;
  const set = () => {
    ctx.font = `${theme.weight} ${type}px ${theme.display}`;
    ctx.letterSpacing = `${type * theme.spacing}px`;
    lines = wrap(ctx, message, room.width);
  };
  set();
  while (type > 12 && (lines.length > 3 || lines.length * type * 1.14 > room.height
    || lines.some(line => ctx.measureText(line).width > room.width))) { type -= 1; set(); }
  for (let narrower = room.width; narrower > room.width * 0.4; narrower -= 6) {
    const even = wrap(ctx, message, narrower);
    if (even.length > lines.length || even.some(line => ctx.measureText(line).width > narrower)) break;
    lines = even;
  }
  ctx.fillStyle = theme.ink;
  const middle = ruleAt + label * 0.7 + room.height / 2;
  lines.forEach((line, i) => ctx.fillText(line, width / 2, middle + (i - (lines.length - 1) / 2) * type * 1.14));
  grain(ctx, width, height);
  return canvas;
}

export function createArt(canvas, { calm = false } = {}) {
  const ctx = canvas.getContext('2d');
  let ratio = 1;
  let width = 0;
  let height = 0;
  let size;
  let theme;
  let halves;
  let strip;
  let message = '';
  let flying = null;
  let tornAt = 0;
  let burst;

  function resize(nextWidth, nextHeight) {
    width = nextWidth;
    height = nextHeight;
    ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    size = measure(width, height);
    theme = readTheme(canvas);
    halves = { left: makeHalf('left', size, theme, ratio), right: makeHalf('right', size, theme, ratio) };
    strip = message && makeStrip(message, size, theme, ratio);
    return size;
  }

  function setMessage(text) {
    message = text;
    flying = null;
    burst = null;
    strip = makeStrip(text, size, theme, ratio);
  }

  // Draws a half in thin slices. Folded panels are narrower and shaded; pulling flattens them.
  function drawHalf(pen, side, shown) {
    const art = halves[side];
    const flat = size.flat / 2;
    const fold = clamp(1 - shown / flat, 0, 0.5) * 2;
    const slices = Math.ceil(flat / 2);
    const sliceArt = art.width / slices;
    const sliceShown = shown / slices;
    const tall = art.height / ratio;
    const panels = 4;
    for (let i = 0; i < slices; i++) {
      // Count from the perforation outwards so both halves mirror each other.
      const fromTear = side === 'left' ? 1 - (i + 0.5) / slices : (i + 0.5) / slices;
      const panel = fromTear * panels;
      const ridge = Math.abs(((panel + 1) % 2) - 1);
      const squeeze = 1 - fold * 0.085 * ridge;
      const x = side === 'left' ? -shown + i * sliceShown : i * sliceShown;
      const lift = -size.tall / 2 * squeeze;
      pen.drawImage(art, i * sliceArt, 0, Math.min(sliceArt + 1, art.width - i * sliceArt), art.height, x, lift, sliceShown + 0.6, tall * squeeze);
    }
  }

  // Shading goes on top as one gradient per panel, clipped to paper already drawn on this layer.
  function shadeHalf(layer, side, shown) {
    const flat = size.flat / 2;
    const fold = clamp(1 - shown / flat, 0, 0.5) * 2;
    const direction = side === 'left' ? -1 : 1;
    layer.save();
    layer.globalCompositeOperation = 'source-atop';
    for (let panel = 0; panel < 4; panel++) {
      const from = direction * shown * panel / 4;
      const to = direction * shown * (panel + 1) / 4;
      const shade = layer.createLinearGradient(from, 0, to, 0);
      const dark = panel % 2 === 0 ? [0.02, 0.2] : [0.26, 0.05];
      shade.addColorStop(0, `rgba(24,14,40,${0.015 + dark[0] * fold})`);
      shade.addColorStop(1, `rgba(24,14,40,${0.015 + dark[1] * fold})`);
      layer.fillStyle = shade;
      layer.fillRect(Math.min(from, to), -size.tall, Math.abs(to - from) + 0.5, size.tall * 2);
    }
    layer.restore();
  }

  const layers = { left: document.createElement('canvas'), right: document.createElement('canvas') };
  function paintHalf(side, shown, place) {
    const layer = layers[side];
    const reach = Math.ceil(size.flat * 0.62);
    const layerHeight = Math.ceil(size.tall * 1.6);
    const pixelWidth = Math.ceil(reach * ratio);
    const pixelHeight = Math.ceil(layerHeight * ratio);
    if (layer.width !== pixelWidth || layer.height !== pixelHeight) { layer.width = pixelWidth; layer.height = pixelHeight; }
    const pen = layer.getContext('2d');
    const originX = side === 'left' ? reach - 2 : 2;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, pixelWidth, pixelHeight);
    pen.setTransform(ratio, 0, 0, ratio, originX * ratio, layerHeight * 0.45 * ratio);
    drawHalf(pen, side, shown);
    shadeHalf(pen, side, shown);
    ctx.save();
    ctx.globalAlpha = place.alpha ?? 1;
    ctx.translate(place.x, place.y);
    ctx.rotate(place.angle);
    ctx.shadowColor = 'rgba(20,10,35,.38)';
    ctx.shadowBlur = 20 * ratio;
    ctx.shadowOffsetY = 8 * ratio;
    ctx.drawImage(layer, -originX, -layerHeight * 0.45, pixelWidth / ratio, pixelHeight / ratio);
    ctx.restore();
  }

  function shownHalf(note) {
    return Math.min(size.flat / 2 * 1.04, size.half + note.spread / 2);
  }

  // The tear runs from top to bottom, so each half swings out from the last tie that still holds.
  function halfPlaces(note) {
    const opened = note.broken / TIES;
    const pivot = (opened - 0.5) * size.tall;
    const swing = opened * 0.13 + clamp(note.tension - 0.5, 0, 0.6) * 0.03;
    const slack = Math.max(0, size.half + note.spread / 2 - shownHalf(note));
    const shake = !calm && note.tension > 0.6 && !note.torn ? (Math.random() - 0.5) * 1.6 * note.tension : 0;
    const place = direction => {
      const turn = direction * swing;
      // Rotate about the pivot on the tear line.
      const localX = pivot * Math.sin(turn) + direction * (slack + opened * 1.5);
      const localY = pivot - pivot * Math.cos(turn);
      return {
        x: note.x + Math.cos(note.angle) * localX - Math.sin(note.angle) * localY + shake,
        y: note.y + Math.sin(note.angle) * localX + Math.cos(note.angle) * localY,
        angle: note.angle + turn,
      };
    };
    return { left: place(-1), right: place(1) };
  }

  function drawFibres(note) {
    if (note.broken >= TIES || note.tension < 0.1) return;
    ctx.save();
    ctx.translate(note.x, note.y);
    ctx.rotate(note.angle);
    ctx.strokeStyle = theme.paper;
    ctx.lineCap = 'round';
    for (let i = note.broken; i < Math.min(TIES, note.broken + 3); i++) {
      const y = (i / TIES - 0.5) * size.tall;
      const reach = 2 + (note.broken + 3 - i) * note.tension * 1.6;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-reach, y + rough(i) * 3);
      ctx.lineTo(reach, y + rough(i + 9) * 3);
      ctx.stroke();
    }
    ctx.restore();
  }

  function tear(note, speed, now) {
    tornAt = now;
    const places = halfPlaces(note);
    const shown = shownHalf(note);
    const launch = clamp(Math.abs(speed.spread) * 0.5, 190, 620);
    flying = {
      shown,
      left: { ...places.left, vx: -launch, vy: -70, spin: -1.3 },
      right: { ...places.right, vx: launch, vy: -90, spin: 1.1 },
    };
    burst = { x: note.x, y: note.y, seed: Math.random() * 100 };
  }

  // The message unrolls in short pushes, one row at a time, like a receipt printer.
  function unrolled(age) {
    if (calm) return 1;
    const rows = 7;
    const beat = 105;
    const at = clamp((age - 90) / beat, 0, rows);
    const row = Math.floor(at);
    return clamp((row + easeOut((at - row) * 1.5)) / rows);
  }

  function drawStrip(age) {
    const { width: wide, top, height: tall } = size.strip;
    const open = unrolled(age);
    const left = (width - wide) / 2;
    const visible = tall * open;
    ctx.save();
    ctx.globalAlpha = calm ? clamp(age / 200) : clamp(age / 90);
    ctx.shadowColor = 'rgba(20,10,35,.34)';
    ctx.shadowBlur = 22 * ratio;
    ctx.shadowOffsetY = 7 * ratio;
    if (visible > 1) ctx.drawImage(strip, 0, 0, strip.width, Math.max(1, strip.height * open), left, top, wide, visible);
    if (open < 1) {
      const radius = 5 + (1 - open) * tall * 0.07;
      const roll = ctx.createLinearGradient(0, top + visible - radius, 0, top + visible + radius);
      roll.addColorStop(0, theme.tint);
      roll.addColorStop(0.35, theme.paper);
      roll.addColorStop(1, theme.bright);
      ctx.fillStyle = roll;
      ctx.beginPath();
      ctx.roundRect(left - 2, top + visible - radius, wide + 4, radius * 2, Math.min(radius, 6));
      ctx.fill();
    }
    ctx.restore();
  }

  // Paper confetti bursts from the tear and is still drifting down when the reaction photo is taken.
  // It stays behind the message and is gone before the last pose. With reduced motion it holds still.
  function drawConfetti(age) {
    const fade = clamp(age / (calm ? 200 : 60)) * (1 - clamp((age - 2700) / 800));
    if (!burst || !fade) return;
    const seconds = calm ? 1.85 : age / 1000;
    const drag = 2.6;
    const thrown = (1 - Math.exp(-drag * seconds)) / drag;
    const colours = [theme.accent, theme.bright, theme.paper, theme.accent, theme.tint];
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.shadowColor = 'rgba(20,10,35,.3)';
    ctx.shadowBlur = 3 * ratio;
    for (let i = 0; i < 80; i++) {
      const pick = n => rough(burst.seed + i * 1.7 + n * 31);
      // More pieces fly to the sides than straight up, which keeps faces clear.
      const sideways = (i % 2 ? 1 : -1) * pick(1) ** 0.55 * width * 1.5;
      const fall = height * (0.1 + pick(2) * 0.12);
      const up = -height * (0.5 + pick(3) * 2.1);
      const long = clamp(width * 0.014, 6, 13) * (0.7 + pick(4) * 0.6);
      ctx.save();
      ctx.translate(
        burst.x + sideways * thrown + Math.sin(seconds * 2.4 + pick(5) * 6) * width * 0.012 * Math.min(1, seconds),
        burst.y + fall * seconds + (up - fall) * thrown,
      );
      ctx.rotate(pick(6) * 6 + seconds * (pick(7) - 0.5) * 5);
      ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(seconds * (1.5 + pick(8) * 2) + pick(9) * 6)));
      ctx.fillStyle = colours[i % colours.length];
      ctx.fillRect(-long / 2, -long * 0.3, long, long * 0.6);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawHands(hands) {
    for (const hand of hands) {
      ctx.save();
      ctx.lineWidth = 3;
      ctx.shadowColor = '#0008';
      ctx.shadowBlur = 5 * ratio;
      ctx.beginPath();
      ctx.arc(hand.x, hand.y, hand.gripping ? 9 : 17, 0, Math.PI * 2);
      ctx.strokeStyle = '#fff';
      if (hand.gripping) { ctx.fillStyle = theme.accent; ctx.fill(); }
      ctx.stroke();
      ctx.restore();
    }
  }

  // Rings on the two tabs show where to pinch.
  function drawTargets(note, tab, now) {
    if (note.tension > 0.12) return;
    const inset = size.half * 0.07;
    for (const side of ['left', 'right']) {
      if (note.held[side]) continue;
      const edge = tab(side);
      const inward = side === 'left' ? inset : -inset;
      const point = { x: edge.x + Math.cos(note.angle) * inward, y: edge.y + Math.sin(note.angle) * inward };
      const pulse = calm ? 0.5 : (Math.sin(now / 420) + 1) / 2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(point.x, point.y, 21 + pulse * 6, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.shadowColor = '#0009';
      ctx.shadowBlur = 5 * ratio;
      ctx.strokeStyle = `rgba(255,255,255,${0.95 - pulse * 0.35})`;
      ctx.stroke();
      ctx.restore();
    }
  }

  function draw({ note, tab, hands = [], now, dt, targets }) {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!note.torn) {
      const places = halfPlaces(note);
      const shown = shownHalf(note);
      paintHalf('left', shown, places.left);
      paintHalf('right', shown, places.right);
      drawFibres(note);
      if (targets) drawTargets(note, tab, now);
      drawHands(hands);
      return;
    }
    const age = now - tornAt;
    drawConfetti(age);
    drawStrip(age);
    const fade = 1 - clamp((age - (calm ? 0 : 260)) / (calm ? 180 : 520));
    if (flying && fade > 0) {
      for (const side of ['left', 'right']) {
        const half = flying[side];
        if (!calm) {
          half.vy += 900 * dt;
          half.x += half.vx * dt;
          half.y += half.vy * dt;
          half.angle += half.spin * dt;
        }
        paintHalf(side, flying.shown, { ...half, alpha: fade });
      }
    }
  }

  function clear() {
    message = '';
    strip = flying = burst = null;
    canvas.width = canvas.height = 1;
    for (const layer of Object.values(layers)) layer.width = layer.height = 1;
  }

  // When the whole message is readable, in milliseconds after the tear.
  return { resize, setMessage, draw, tear, clear, readableAfter: calm ? 200 : 850 };
}
