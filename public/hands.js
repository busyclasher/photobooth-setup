// Turns hand landmarks into up to two steady points that are either open or gripping.

const PINCH = { close: 0.34, open: 0.52 };
const FIST = { close: 1.2, open: 1.42 };
const lostAfter = 380;
const coastFor = 130;

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// A pinch or a closed hand both count, so nobody needs a precise finger shape.
export function readHand(points, gripping = false) {
  const size = Math.max(distance(points[0], points[9]), distance(points[5], points[17]) * 1.25, 1);
  const pinch = distance(points[4], points[8]) / size;
  const curl = [8, 12, 16, 20].reduce((sum, tip) => sum + distance(points[tip], points[0]), 0) / 4 / size;
  const limit = gripping ? 'open' : 'close';
  return {
    x: (points[4].x + points[8].x) / 2, y: (points[4].y + points[8].y) / 2, size,
    gripping: pinch < PINCH[limit] || curl < FIST[limit],
  };
}

export function createHands() {
  let tracks = [];
  let nextId = 1;

  // `found` holds one array of 21 stage-pixel points per hand.
  function see(found, now) {
    const unused = new Set(tracks);
    for (const points of found) {
      const raw = readHand(points);
      let track = null;
      let nearest = raw.size * 3.5;
      for (const candidate of unused) {
        const gap = distance(candidate, raw);
        if (gap < nearest) { nearest = gap; track = candidate; }
      }
      if (!track) {
        if (tracks.length >= 2) continue;
        tracks.push({ id: nextId++, x: raw.x, y: raw.y, vx: 0, vy: 0, size: raw.size, gripping: false, seen: now });
        continue;
      }
      unused.delete(track);
      const hand = readHand(points, track.gripping);
      const dt = Math.max(0.008, (now - track.seen) / 1000);
      // Smooth a still hand heavily and a fast one barely, so it is steady without lagging.
      const pace = distance(track, hand) / dt / hand.size;
      const follow = 1 - Math.exp(-dt * (9 + pace * 16));
      const x = track.x + (hand.x - track.x) * follow;
      const y = track.y + (hand.y - track.y) * follow;
      Object.assign(track, {
        vx: (x - track.x) / dt, vy: (y - track.y) / dt, x, y, size: hand.size, gripping: hand.gripping, seen: now,
      });
    }
  }

  // Fast pulls blur for a few frames. Coast through the gap instead of dropping the note.
  function at(now) {
    tracks = tracks.filter(track => now - track.seen < lostAfter);
    return tracks.map(track => {
      const ahead = Math.min(now - track.seen, coastFor) / 1000;
      return { id: track.id, x: track.x + track.vx * ahead, y: track.y + track.vy * ahead, size: track.size, gripping: track.gripping };
    });
  }

  return { see, at, clear() { tracks = []; } };
}

// Starts the tracker. `toStage` converts a 0–1 camera position to stage pixels.
export function openTracker({ video, toStage, onReady, onFail }) {
  const hands = createHands();
  let worker;
  let busy = false;
  let ready = false;
  let closed = false;
  let lastFrame = -1;
  const timeout = setTimeout(() => fail('Hand tracking took too long to load.'), 30000);

  function close() {
    closed = true;
    clearTimeout(timeout);
    worker?.terminate();
    hands.clear();
  }
  function fail(message) {
    if (closed) return;
    close();
    onFail(message);
  }

  try {
    worker = new Worker('/hands-worker.js', { type: 'module' });
    worker.onerror = event => { event.preventDefault(); fail(event.message || 'Hand tracking could not start.'); };
    worker.onmessage = ({ data }) => {
      if (closed) return;
      if (data.type === 'failed') fail(data.message);
      else if (data.type === 'ready') { ready = true; clearTimeout(timeout); onReady(); }
      else { busy = false; hands.see(data.hands.map(points => points.map(toStage)), performance.now()); }
    };
  } catch (error) {
    queueMicrotask(() => fail(error.message));
  }

  async function look() {
    if (!ready || busy || closed || video.readyState < 2 || video.currentTime === lastFrame) return;
    busy = true;
    lastFrame = video.currentTime;
    try {
      const width = Math.min(640, video.videoWidth);
      const frame = await createImageBitmap(video, { resizeWidth: width, resizeHeight: Math.round(width * video.videoHeight / video.videoWidth) });
      if (closed) frame.close();
      else worker.postMessage({ frame, time: performance.now() }, [frame]);
    } catch { busy = false; }
  }

  return { look, at: hands.at, close, get ready() { return ready; } };
}
