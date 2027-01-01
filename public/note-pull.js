// How the cookie (`note`) moves and when it breaks. No drawing and no DOM, so it can be tested on its own.
// Positions are in stage pixels. A grip is the point where a hand, finger or key press holds one side.

export const TIES = 12;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export function createPull() {
  const note = {
    x: 0, y: 0, angle: 0, spread: 0, tension: 0, broken: 0, torn: false, locked: false,
    held: { left: null, right: null },
  };
  const speed = { x: 0, y: 0, angle: 0, spread: 0 };
  let home = { x: 0, y: 0, half: 100, travel: 200, top: 0, bottom: 1 };
  let tearing = 0;
  let halfway = false;
  let placed = false;

  const tab = side => {
    const reach = (home.half + note.spread / 2) * (side === 'left' ? -1 : 1);
    return { x: note.x + Math.cos(note.angle) * reach, y: note.y + Math.sin(note.angle) * reach };
  };

  function layout(next) {
    home = next;
    if (!placed) Object.assign(note, { x: home.x, y: home.y });
    placed = true;
  }

  // Keep the distance between the hand and the tab, so the note never jumps when it is picked up.
  function hold(side, point) {
    const edge = tab(side);
    note.held[side] = { dx: edge.x - point.x, dy: edge.y - point.y, x: edge.x, y: edge.y, point };
  }
  function move(side, point) {
    const grip = note.held[side];
    if (!grip) return;
    grip.point = point;
    grip.x = point.x + grip.dx;
    grip.y = point.y + grip.dy;
  }
  function release(side) { note.held[side] = null; }

  // A locked note can be moved around but not opened. Unlocking picks it up afresh, so it never rips at once.
  function lock() { note.locked = true; }
  function unlock() {
    note.locked = false;
    for (const side of ['left', 'right']) if (note.held[side]) hold(side, note.held[side].point);
  }

  function step(dt) {
    if (note.torn) return null;
    const { left, right } = note.held;
    const any = left || right;
    let target = { x: home.x, y: home.y, angle: 0, spread: 0 };
    let pull = 0;
    if (any) {
      // With one hand, the other side stays where the note hangs, and a shorter pull is enough.
      const a = left || { x: home.x - home.half, y: home.y };
      const b = right || { x: home.x + home.half, y: home.y };
      const dx = Math.max(1, b.x - a.x);
      const dy = b.y - a.y;
      pull = Math.max(0, Math.hypot(dx, dy) - home.half * 2) * (left && right ? 1 : 1.4);
      if (note.locked) pull = Math.min(pull, home.travel * 0.12);
      const strain = pull / home.travel;
      target = {
        x: (a.x + b.x) / 2,
        // Stay low on the picture so the note never covers a face.
        y: clamp((a.y + b.y) / 2, home.top, home.bottom),
        angle: clamp(Math.atan2(dy, dx), -0.38, 0.38),
        // A cookie is stiff: it barely gives until the crack runs, then the halves come apart with it.
        spread: home.travel * (0.02 * Math.min(1, strain) + 0.5 * (note.broken / TIES) ** 1.5 * (1 - Math.exp(-1.5 * strain))),
      };
    }
    for (const key of ['x', 'y', 'angle', 'spread']) {
      if (any) {
        const before = note[key];
        note[key] += (target[key] - before) * (1 - Math.exp(-dt * 30));
        speed[key] = (note[key] - before) / Math.max(dt, 0.001);
      } else {
        speed[key] += ((target[key] - note[key]) * 210 - speed[key] * 17) * dt;
        note[key] += speed[key] * dt;
      }
    }
    note.spread = Math.max(-home.half * 0.12, note.spread);
    note.tension = clamp(pull / home.travel, 0, 1.4);

    const events = [];
    // The crack runs one step (`tie`) at a time and never heals, so a second try is easier.
    if (note.tension > 0.34) {
      tearing += dt * 20 * ((note.tension - 0.34) / 0.66) ** 1.3;
      while (tearing >= 1 && note.broken < TIES) { tearing--; note.broken++; events.push('tie'); }
    }
    // The mid-crack photo waits until the crack is easy to see.
    if (!halfway && note.broken >= TIES / 2) { halfway = true; events.push('half'); }
    if (note.broken >= TIES) { note.torn = true; events.push('torn'); }
    return events;
  }

  return { note, speed, tab, layout, hold, move, release, lock, unlock, step };
}
