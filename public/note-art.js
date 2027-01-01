// Draws the fortune cookie, the crack and the fortune slip. Everything is drawn in code.
import { TIES } from './note-pull.js';

const mono = 'Menlo, "Courier New", monospace';
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const easeOut = t => 1 - (1 - clamp(t)) ** 3;
// Fixed pseudo-random numbers, so a cracked edge looks the same in every frame.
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

// Sizes for the stage. The cookie and slip stay in the lower part of the picture, below the guest's face.
export function measure(width, height) {
  // On a phone the picture is small, so the cookie and the fortune take up more of it.
  const compact = width < 480;
  const rest = Math.min(width * (compact ? 0.46 : 0.38), height * (compact ? 0.72 : 0.62));
  const tall = rest * 0.56;
  const strip = compact ? width * 0.9 : Math.min(width * 0.64, height * 1.12);
  const top = height * (compact ? 0.62 : 0.64);
  return {
    half: rest / 2, tall,
    home: { x: width / 2, y: height * 0.79, half: rest / 2, travel: clamp(width * 0.32, 105, 330), top: height * 0.74, bottom: height * 0.82 },
    strip: { width: strip, top, height: height * 0.97 - top },
  };
}

const baked = { light: '#fbdc9a', body: '#eeb35c', deep: '#cf8434', toast: '#9c5a20', crack: '#5f3210', crumb: '#fde7b8' };

// A round wafer folded in half, then bent: one dome on top, two tapered ends, and a pinch underneath.
function cookiePath(ctx, { half: a, tall: h }) {
  ctx.beginPath();
  ctx.moveTo(0, h * -0.5);
  for (const side of [1, -1]) {
    const to = (...points) => ctx.bezierCurveTo(...points.map((value, i) => (i % 2 ? value * h : value * a * side)));
    if (side === 1) {
      to(0.42, -0.5, 0.78, -0.3, 0.93, 0.08);
      to(1.0, 0.25, 1.03, 0.42, 0.93, 0.47);
      to(0.8, 0.54, 0.62, 0.48, 0.46, 0.4);
      to(0.3, 0.32, 0.13, 0.33, 0, 0.21);
    } else {
      to(0.13, 0.33, 0.3, 0.32, 0.46, 0.4);
      to(0.62, 0.48, 0.8, 0.54, 0.93, 0.47);
      to(1.03, 0.42, 1.0, 0.25, 0.93, 0.08);
      to(0.78, -0.3, 0.42, -0.5, 0, -0.5);
    }
  }
  ctx.closePath();
}

// Where the cookie cracks, from the top of the fold down to the pinch.
function crackLine({ half, tall }) {
  return Array.from({ length: TIES + 1 }, (_, i) => ({
    x: i && i < TIES ? (rough(i * 3.1) - 0.5) * half * 0.17 : 0,
    y: tall * (-0.5 + 0.71 * i / TIES),
  }));
}

const roomAround = size => ({ x: size.half * 1.12 + 30, y: size.tall * 0.62 + 30 });

// The shadow is baked in, because blurring it again in every frame is slow.
function withShadow(art, size, ratio) {
  const room = roomAround(size);
  const [canvas, ctx] = surface(room.x * 2, room.y * 2, ratio);
  ctx.shadowColor = 'rgba(20,10,35,.42)';
  ctx.shadowBlur = 20 * ratio;
  ctx.shadowOffsetY = 8 * ratio;
  ctx.drawImage(art, 0, 0, room.x * 2, room.y * 2);
  return canvas;
}

function makeCookie(size, ratio) {
  const { half: a, tall: h } = size;
  const room = roomAround(size);
  const [canvas, ctx] = surface(room.x * 2, room.y * 2, ratio);
  ctx.translate(room.x, room.y);
  cookiePath(ctx, size);
  const base = ctx.createLinearGradient(0, h * -0.5, 0, h * 0.5);
  base.addColorStop(0, baked.light);
  base.addColorStop(0.45, baked.body);
  base.addColorStop(1, baked.deep);
  ctx.fillStyle = base;
  ctx.fill();
  ctx.save();
  ctx.clip();

  // The folded edge runs from end to end: a dark opening, then the front layer with a bright rim.
  const rim = (lift, bow) => {
    ctx.moveTo(a * -1.02, h * (0.3 + lift));
    ctx.bezierCurveTo(a * -0.74, h * (-0.06 + lift - bow), a * -0.36, h * (-0.2 + lift - bow), 0, h * (-0.2 + lift - bow));
    ctx.bezierCurveTo(a * 0.36, h * (-0.2 + lift - bow), a * 0.74, h * (-0.06 + lift - bow), a * 1.02, h * (0.3 + lift));
  };
  const front = ctx.createLinearGradient(0, h * -0.2, 0, h * 0.5);
  front.addColorStop(0, baked.light);
  front.addColorStop(0.3, baked.body);
  front.addColorStop(1, baked.deep);
  for (const [lift, bow, fill] of [[0, 0.075, baked.toast], [0.005, 0.03, baked.crack], [0.01, 0, front]]) {
    ctx.beginPath();
    rim(lift, bow);
    ctx.lineTo(a * 1.2, h * 0.8);
    ctx.lineTo(a * -1.2, h * 0.8);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.beginPath();
  rim(0.035, 0);
  ctx.strokeStyle = 'rgba(255,244,212,.8)';
  ctx.lineWidth = Math.max(1.5, h * 0.03);
  ctx.stroke();

  // Creases fan out from the pinch.
  const pinch = ctx.createRadialGradient(0, h * 0.22, 0, 0, h * 0.22, a * 0.42);
  pinch.addColorStop(0, 'rgba(120,64,20,.6)');
  pinch.addColorStop(1, 'rgba(120,64,20,0)');
  ctx.fillStyle = pinch;
  ctx.fillRect(a * -0.5, h * -0.14, a, h * 0.5);
  ctx.strokeStyle = 'rgba(120,64,20,.5)';
  ctx.lineWidth = Math.max(1, h * 0.012);
  ctx.lineCap = 'round';
  for (const x of [-0.2, -0.08, 0.08, 0.2]) {
    ctx.beginPath();
    ctx.moveTo(a * x * 0.25, h * 0.2);
    ctx.quadraticCurveTo(a * x * 0.6, h * 0.1, a * x, h * -0.02);
    ctx.stroke();
  }
  // A soft shine on the dome.
  const shine = ctx.createRadialGradient(a * -0.3, h * -0.42, 0, a * -0.3, h * -0.42, a * 0.5);
  shine.addColorStop(0, 'rgba(255,246,214,.85)');
  shine.addColorStop(1, 'rgba(255,246,214,0)');
  ctx.fillStyle = shine;
  ctx.fillRect(a * -1, h * -0.6, a * 1.4, h * 0.34);
  // Oven freckles.
  for (let i = 0; i < 90; i++) {
    ctx.globalAlpha = 0.1 + rough(i + 0.4) * 0.22;
    ctx.fillStyle = baked.toast;
    ctx.beginPath();
    ctx.arc((rough(i) - 0.5) * a * 2, (rough(i + 0.2) - 0.5) * h, a * (0.004 + rough(i + 0.6) * 0.012), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  cookiePath(ctx, size);
  ctx.strokeStyle = 'rgba(156,90,32,.75)';
  ctx.lineWidth = Math.max(3, h * 0.045);
  ctx.stroke();
  ctx.restore();
  return canvas;
}

// Half of the same cookie, cut along the crack with a pale, crumbly edge.
function breakCookie(whole, side, size, ratio) {
  const room = roomAround(size);
  const [canvas, ctx] = surface(room.x * 2, room.y * 2, ratio);
  ctx.translate(room.x, room.y);
  const line = crackLine(size);
  const edge = side === 'left' ? -room.x : room.x;
  ctx.beginPath();
  ctx.moveTo(edge, -room.y);
  ctx.lineTo(line[0].x, -room.y);
  for (const point of line) ctx.lineTo(point.x, point.y);
  ctx.lineTo(line.at(-1).x, room.y);
  ctx.lineTo(edge, room.y);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(whole, -room.x, -room.y, room.x * 2, room.y * 2);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.lineJoin = 'round';
  for (const [colour, thick] of [[baked.toast, 0.075], [baked.crumb, 0.05]]) {
    ctx.beginPath();
    line.forEach((point, i) => (i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)));
    ctx.strokeStyle = colour;
    ctx.lineWidth = size.half * thick * 2;
    ctx.stroke();
  }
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

// The fortune, set as large as it fits on up to three even lines.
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
    ctx.fillText('Your fortune', width / 2, depth + label * 1.35);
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
  let whole;
  let halves;
  let chips = [];
  let chipped = 0;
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
    const cookie = makeCookie(size, ratio);
    const half = side => withShadow(breakCookie(cookie, side, size, ratio), size, ratio);
    whole = withShadow(cookie, size, ratio);
    halves = { left: half('left'), right: half('right') };
    strip = message && makeStrip(message, size, theme, ratio);
    return size;
  }

  function setMessage(text) {
    message = text;
    flying = null;
    burst = null;
    chips = [];
    chipped = 0;
    strip = makeStrip(text, size, theme, ratio);
  }

  function paint(art, place) {
    const room = roomAround(size);
    ctx.save();
    ctx.globalAlpha = place.alpha ?? 1;
    ctx.translate(place.x, place.y);
    ctx.rotate(place.angle);
    ctx.drawImage(art, -room.x, -room.y, room.x * 2, room.y * 2);
    ctx.restore();
  }

  // The crack runs from top to bottom, so each half swings out from the last bit that still holds.
  function halfPlaces(note) {
    const opened = note.broken / TIES;
    const pivot = size.tall * (-0.5 + 0.71 * opened);
    const swing = opened * 0.2 + clamp(note.tension - 0.5, 0, 0.6) * 0.04;
    const slack = Math.max(0, note.spread / 2);
    const shake = !calm && note.tension > 0.25 && !note.torn ? (Math.random() - 0.5) * 2 * note.tension : 0;
    const place = direction => {
      const turn = direction * swing;
      const localX = pivot * Math.sin(turn) + direction * slack;
      const localY = pivot - pivot * Math.cos(turn);
      return {
        x: note.x + Math.cos(note.angle) * localX - Math.sin(note.angle) * localY + shake,
        y: note.y + Math.sin(note.angle) * localX + Math.cos(note.angle) * localY,
        angle: note.angle + turn,
      };
    };
    return { left: place(-1), right: place(1) };
  }

  // The fortune peeks out of the cookie and shows through the gap as it opens.
  function drawPeek(note) {
    const long = size.half * 2.02;
    const thick = size.tall * 0.2;
    ctx.save();
    ctx.translate(note.x, note.y);
    ctx.rotate(note.angle - 0.3);
    ctx.shadowColor = 'rgba(20,10,35,.3)';
    ctx.shadowBlur = 6 * ratio;
    ctx.fillStyle = theme.paper;
    ctx.fillRect(size.half * -0.5, size.tall * -0.2, long * 0.74, thick);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = theme.bright;
    ctx.fillRect(size.half * -0.5, size.tall * -0.2 + thick * 0.42, long * 0.69, Math.max(1.5, thick * 0.12));
    ctx.restore();
  }

  // Hairline cracks show that the cookie is about to give.
  function drawCracks(note) {
    const reach = note.broken + clamp((note.tension - 0.08) / 0.26) * 5;
    if (reach < 0.5) return;
    const line = crackLine(size);
    ctx.save();
    ctx.translate(note.x, note.y);
    ctx.rotate(note.angle);
    ctx.strokeStyle = baked.crack;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1.5, size.tall * 0.014);
    ctx.beginPath();
    for (let i = note.broken; i <= Math.min(TIES, reach); i++) {
      const point = line[i];
      if (i === note.broken) ctx.moveTo(point.x, point.y); else ctx.lineTo(point.x, point.y);
      if (i > note.broken && i % 2) {
        const way = i % 4 === 1 ? 1 : -1;
        ctx.lineTo(point.x + way * size.half * 0.1, point.y + size.tall * 0.035);
        ctx.moveTo(point.x, point.y);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  function crumb(x, y, long, turn, colour) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(long * -0.5, long * 0.1);
    ctx.lineTo(long * -0.1, long * -0.42);
    ctx.lineTo(long * 0.48, long * -0.12);
    ctx.lineTo(long * 0.2, long * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Crumbs drop each time the crack grows.
  function drawChips(note, now) {
    if (calm) return;
    const line = crackLine(size);
    for (; chipped < note.broken; chipped++) {
      for (let i = 0; i < 3; i++) chips.push({ at: now, x: note.x + line[chipped].x, y: note.y + line[chipped].y, seed: chipped * 7 + i });
    }
    chips = chips.filter(chip => now - chip.at < 1100);
    for (const { at, x, y, seed } of chips) {
      const t = (now - at) / 1000;
      crumb(
        x + (rough(seed) - 0.5) * size.half * 1.3 * t,
        y - size.tall * (0.3 + rough(seed + 0.3) * 0.5) * t + height * 1.5 * t * t,
        size.half * (0.035 + rough(seed + 0.6) * 0.05), seed + t * 6, seed % 2 ? baked.body : baked.crumb,
      );
    }
  }

  function tear(note, speed, now) {
    tornAt = now;
    const places = halfPlaces(note);
    const launch = clamp(Math.abs(speed.spread) * 0.5, 190, 620);
    flying = {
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

  // Crumbs and paper confetti burst from the cookie. The confetti is still drifting down when the reaction photo is taken.
  // It stays behind the fortune and is gone before the last pose. With reduced motion it holds still.
  function drawConfetti(age) {
    const fade = clamp(age / (calm ? 200 : 60)) * (1 - clamp((age - 2700) / 800));
    if (!burst || !fade) return;
    const seconds = calm ? 1.85 : age / 1000;
    const drag = 2.6;
    const thrown = (1 - Math.exp(-drag * seconds)) / drag;
    const colours = [theme.accent, theme.bright, theme.paper, theme.accent, theme.tint];
    ctx.save();
    ctx.globalAlpha = fade;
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
    for (let i = 0; i < 34 && !calm; i++) {
      const pick = n => rough(burst.seed + 400 + i * 2.3 + n * 17);
      crumb(
        burst.x + (pick(1) - 0.5) * width * 2.2 * thrown,
        burst.y - height * (0.3 + pick(2) * 1.5) * thrown + height * 0.42 * seconds * seconds,
        size.half * (0.05 + pick(3) * 0.09), i + seconds * (pick(4) - 0.5) * 12, [baked.body, baked.crumb, baked.deep][i % 3],
      );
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

  // Rings on the two ends show where to pinch.
  function drawTargets(note, tab, now) {
    if (note.tension > 0.12) return;
    const inset = size.half * 0.17;
    const drop = size.tall * 0.14;
    for (const side of ['left', 'right']) {
      if (note.held[side]) continue;
      const edge = tab(side);
      const inward = side === 'left' ? inset : -inset;
      const point = { x: edge.x + Math.cos(note.angle) * inward - Math.sin(note.angle) * drop, y: edge.y + Math.sin(note.angle) * inward + Math.cos(note.angle) * drop };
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
      drawPeek(note);
      if (note.broken) for (const side of ['left', 'right']) paint(halves[side], places[side]);
      else paint(whole, { x: places.left.x, y: note.y, angle: note.angle });
      drawCracks(note);
      drawChips(note, now);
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
        paint(halves[side], { ...half, alpha: fade });
      }
    }
  }

  function clear() {
    message = '';
    strip = flying = burst = null;
    canvas.width = canvas.height = 1;
    chips = [];
    chipped = 0;
  }

  // When the whole message is readable, in milliseconds after the tear.
  return { resize, setMessage, draw, tear, clear, readableAfter: calm ? 200 : 850 };
}
