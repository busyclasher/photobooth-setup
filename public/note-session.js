// The fortune cookie session: the camera, the ways to pull the cookie open, the four photos and the words on screen.
// Hands, dragging and holding a button all drive the same note in note-pull.js.
import { createArt } from './note-art.js';
import { createPull } from './note-pull.js';
import { openTracker } from './hands.js';
import { nextMessage } from './messages.js';

const sides = ['left', 'right'];
const noHandsAfter = 8000;
const noGripAfter = 16000;
const leftAfter = 60000;
const leavingWarning = 15000;
const shortestPress = 300;
const regrabWithin = 2000;
const capturedTime = 1100;
const reactionAfter = 1000;
const photoWidth = 640;
const photoHeight = 400;

const markup = `
  <div class="capture-top">
    <h1 class="note-title" tabindex="-1">Your fortune cookie</h1>
    <p class="note-shot"></p>
  </div>
  <p class="note-cue" role="status"></p>
  <div class="viewfinder note-view">
    <video autoplay muted playsinline hidden></video>
    <canvas class="note-sample" width="${photoWidth}" height="${photoHeight}" hidden></canvas>
    <canvas class="note-canvas" aria-hidden="true"></canvas>
    <strong class="note-count" aria-hidden="true"></strong>
    <span class="note-flash" aria-hidden="true"></span>
    <strong class="note-captured" role="status"></strong>
  </div>
  <p class="note-message" role="status"></p>
  <div class="actions note-actions">
    <button type="button" class="primary note-hold" hidden>Hold to crack it</button>
    <button type="button" class="outline note-touch" hidden>Open by touch</button>
    <button type="button" class="outline note-leave">Cancel</button>
  </div>`;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export function createNoteSession(root, { onDone, onLeave, onError }) {
  root.innerHTML = markup;
  const find = name => root.querySelector(name);
  const view = find('.note-view');
  const video = find('video');
  const backdrop = find('.note-sample');
  const canvas = find('.note-canvas');
  const cue = find('.note-cue');
  const title = find('.note-title');
  const shotLabel = find('.note-shot');
  const count = find('.note-count');
  const captured = find('.note-captured');
  const flash = find('.note-flash');
  const spoken = find('.note-message');
  const hold = find('.note-hold');
  const touch = find('.note-touch');
  const leave = find('.note-leave');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const art = createArt(canvas, { calm });

  let run = 0;
  let phase = 'idle'; // idle, sealed, pulling, opened
  let options = {};
  let photos = [];
  let onTorn;
  let pull;
  let size;
  let stream;
  let tracker;
  let mode = 'hands';
  let message = '';
  let frame = 0;
  let last = 0;
  let owners = { left: null, right: null };
  let lost = {};
  let press = { down: false, amount: 0, since: 0, auto: false };
  let waiting = { hands: 0, grip: 0 };
  let lastActive = 0;
  let struggled = false;
  let notice = '';
  let cueTimer;

  const say = text => { if (cue.textContent !== text) cue.textContent = text; };

  function layout() {
    const { clientWidth: width, clientHeight: height } = view;
    if (!width || !height) return;
    size = art.resize(width, height);
    pull?.layout(size.home);
  }
  const observer = new ResizeObserver(layout);

  // The picture is mirrored and cropped to fill the view, so hand positions need the same treatment.
  function toStage(point) {
    const { clientWidth: width, clientHeight: height } = view;
    const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
    return {
      x: width / 2 - (point.x - 0.5) * video.videoWidth * scale,
      y: height / 2 + (point.y - 0.5) * video.videoHeight * scale,
    };
  }

  function take(side, owner, point) {
    owners[side] = owner;
    pull.hold(side, point);
  }
  function drop(owner) {
    for (const side of sides) {
      if (owners[side] !== owner) continue;
      owners[side] = null;
      pull.release(side);
      if (!pull.note.torn && pull.note.tension > 0.2) struggled = true;
    }
  }
  const sideOf = owner => sides.find(side => owners[side] === owner);

  function followHands(hands, now) {
    for (const side of sides) {
      const owner = owners[side];
      if (typeof owner !== 'string' || !owner.startsWith('hand-')) continue;
      const hand = hands.find(item => owner === `hand-${item.id}`);
      if (hand?.gripping) continue;
      // The camera lost sight of this hand, rather than the guest letting go.
      if (!hand) lost[side] = { at: now, dx: pull.note.held[side].dx, dy: pull.note.held[side].dy };
      drop(owner);
    }
    for (const hand of hands) {
      if (!hand.gripping) continue;
      const owner = `hand-${hand.id}`;
      const side = sideOf(owner);
      if (side) { pull.move(side, hand); continue; }
      // A hand that comes back mid-pull is already away from the cookie, so it picks up where it left off.
      const back = hand.x < pull.note.x ? 'left' : 'right';
      if (!owners[back] && lost[back] && now - lost[back].at < regrabWithin) {
        take(back, owner, hand);
        Object.assign(pull.note.held[back], { dx: lost[back].dx, dy: lost[back].dy });
        pull.move(back, hand);
        delete lost[back];
        continue;
      }
      const reach = Math.max(70, size.half * 0.8);
      const free = sides.filter(name => !owners[name])
        .map(name => { const tab = pull.tab(name); return { name, gap: Math.hypot(tab.x - hand.x, tab.y - hand.y) }; })
        .sort((a, b) => a.gap - b.gap)[0];
      if (free && free.gap < reach) take(free.name, owner, hand);
    }
  }

  // Holding the button or the space bar pulls both sides apart. Letting go eases back, so repeated presses add up.
  function followPress(now, dt) {
    const active = press.auto || press.down || now - press.since < shortestPress;
    press.amount = Math.min(1.3, Math.max(0, press.amount + (active ? dt / 1.1 : -dt * 1.5)));
    if (!active && press.amount > 0.2) struggled = true;
    if (!press.amount) return drop('press');
    for (const side of sides) {
      const direction = side === 'left' ? -1 : 1;
      if (!owners[side]) take(side, 'press', pull.tab(side));
      if (owners[side] !== 'press') continue;
      const grip = pull.note.held[side];
      grip.x = size.home.x + direction * (size.home.half + size.home.travel * press.amount / 2);
      grip.y = size.home.y;
    }
  }
  function startPress() {
    if (!pull || phase === 'opened') return;
    lastActive = performance.now();
    press.down = true;
    press.since = performance.now();
  }
  function endPress() { press.down = false; }

  function instruct(hands, now) {
    const held = sides.filter(side => owners[side]).length;
    const { tension } = pull.note;
    if (held || hands.length) lastActive = now;
    if (now - lastActive > leftAfter) return onLeave();
    if (held && tension > 0.55) return say('Keep pulling!');
    if (now - lastActive > leftAfter - leavingWarning) return say('Still there? The booth will close soon.');
    if (mode === 'touch') {
      if (held) return say('Keep going…');
      return say(struggled ? 'Almost! Try again.' : `${notice} Drag one side of the cookie, or hold the button.`.trim());
    }
    if (!tracker?.ready) return say('Getting ready…');
    if (hands.length) waiting.hands = now;
    if (held) waiting.grip = now;
    if (!waiting.hands) waiting = { hands: now, grip: now };
    if (now - waiting.hands > noHandsAfter || now - waiting.grip > noGripAfter) offerTouch();
    if (held === 2) return say('Now crack it open!');
    if (held === 1) return say('Pinch the other end too, or just pull.');
    if (!hold.hidden) return say(hands.length ? 'Pinch the cookie and pull, or hold the button.' : 'Can’t see your hands. Drag the cookie, or hold the button.');
    if (struggled) return say('Almost! Pinch and pull again.');
    say(hands.length ? 'Pinch both ends of the cookie.' : 'Show your hands to the camera.');
  }

  function offerTouch() {
    hold.hidden = false;
    touch.hidden = true;
  }

  function showSample(index) {
    if (options.samples) backdrop.getContext('2d').drawImage(options.samples[index], 0, 0);
  }

  function drawNote(now, dt, hands) {
    art.draw({ note: pull.note, tab: pull.tab, hands: hands || [], now, dt, targets: Boolean(hands) });
  }

  // The photo is the picture on screen, without the rings and buttons that help guests pull.
  function snap(index) {
    const photo = Object.assign(document.createElement('canvas'), { width: photoWidth, height: photoHeight });
    const ctx = photo.getContext('2d');
    const { clientWidth: width, clientHeight: height } = view;
    const scale = Math.max(photoWidth / width, photoHeight / height);
    ctx.translate(photoWidth / 2, photoHeight / 2);
    if (options.samples) {
      ctx.drawImage(backdrop, -photoWidth / 2, -photoHeight / 2);
    } else {
      if (video.readyState < 2) throw new Error('No camera frame is available.');
      const fit = Math.max(width / video.videoWidth, height / video.videoHeight) * scale;
      ctx.save();
      ctx.scale(-1, 1);
      ctx.drawImage(video, -video.videoWidth * fit / 2, -video.videoHeight * fit / 2, video.videoWidth * fit, video.videoHeight * fit);
      ctx.restore();
    }
    drawNote(performance.now(), 0);
    ctx.drawImage(canvas, -width * scale / 2, -height * scale / 2, width * scale, height * scale);
    photos[index] = photo;

    captured.textContent = 'Captured';
    flash.classList.remove('active');
    if (options.flash) { void flash.offsetWidth; flash.classList.add('active'); }
    clearTimeout(cueTimer);
    cueTimer = setTimeout(clearCue, capturedTime);
  }
  function clearCue() {
    clearTimeout(cueTimer);
    captured.textContent = '';
    flash.classList.remove('active');
  }

  function open(now) {
    phase = 'opened';
    art.tear(pull.note, pull.speed, now);
    owners = { left: null, right: null };
    press = { down: false, amount: 0, since: 0, auto: false };
    tracker?.close();
    tracker = undefined;
    showSample(2);
    say('Here’s your fortune!');
    spoken.textContent = message;
    // Keep the button's space, so Cancel never slides under the finger of someone still tapping.
    hold.classList.add('spent');
    touch.classList.add('spent');
    if (document.activeElement === hold || document.activeElement === touch) title.focus({ preventScroll: true });
    onTorn();
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (!size) return;
    const dt = Math.min(0.04, Math.max(0.001, (now - last) / 1000));
    last = now;
    let hands = [];
    try {
      if (phase !== 'opened') {
        if (mode === 'hands') {
          tracker?.look();
          hands = tracker?.at(now) || [];
          followHands(hands, now);
        }
        followPress(now, dt);
        const events = pull.step(dt) || [];
        if (events.includes('half')) { snap(1); shotLabel.textContent = 'Photo 3 of 4'; }
        if (events.includes('torn')) open(now);
        else if (phase === 'pulling') instruct(hands, now);
        if (!size) return; // The guest walked away and the session closed.
      }
      drawNote(now, dt, hands);
    } catch (error) { fail(error); }
  }

  function useTouch(reason = '') {
    mode = 'touch';
    notice = reason;
    tracker?.close();
    tracker = undefined;
    for (const side of sides) if (owners[side]?.startsWith('hand-')) drop(owners[side]);
    struggled = false;
    offerTouch();
  }

  function fail(error) {
    if (phase === 'idle') return;
    stop();
    onError(error);
  }

  async function openCamera(current, camera) {
    const wanted = { width: { ideal: 1280 }, height: { ideal: 720 }, ...(camera ? { deviceId: { exact: camera } } : { facingMode: 'user' }) };
    const next = await navigator.mediaDevices.getUserMedia({ video: wanted, audio: false });
    if (current !== run) { next.getTracks().forEach(track => track.stop()); return; }
    stream = next;
    stream.getVideoTracks()[0]?.addEventListener('ended', () => {
      if (current === run) fail(Object.assign(new Error('The camera disconnected.'), { name: 'Disconnected' }));
    });
    video.srcObject = stream;
    await video.play();
    if (current === run) video.hidden = false;
  }

  function track(current) {
    tracker = openTracker({
      video, toStage,
      onReady() {},
      onFail(reason) {
        console.info('Hand tracking:', reason);
        if (current === run && phase !== 'opened') useTouch('Hand tracking isn’t available here.');
      },
    });
  }

  async function countdown(current) {
    for (let remaining = options.seconds; remaining > 0; remaining--) {
      count.textContent = remaining;
      await wait(1000);
      if (current !== run) return;
    }
    count.textContent = '';
  }

  async function start(next) {
    stop();
    const current = ++run;
    options = next;
    phase = 'sealed';
    // Demo mode has no camera, so there are no hands to follow.
    mode = options.samples ? 'touch' : options.mode;
    notice = '';
    struggled = false;
    message = nextMessage();
    pull = createPull();
    pull.lock();
    hold.hidden = mode !== 'touch';
    touch.hidden = mode === 'touch';
    backdrop.hidden = !options.samples;
    shotLabel.textContent = 'Photo 1 of 4';
    say(options.samples ? '' : 'Opening camera…');
    observer.observe(view);
    layout();
    art.setMessage(message);
    title.focus({ preventScroll: true });
    try {
      showSample(0);
      if (!options.samples) await openCamera(current, options.camera);
      if (current !== run) return;
      if (mode === 'hands') track(current);
      last = performance.now();
      frame = requestAnimationFrame(tick);

      say('Photo 1: smile with your cookie!');
      await countdown(current);
      if (current !== run) return;
      snap(0);
      await wait(capturedTime);
      if (current !== run) return;

      const torn = new Promise(resolve => { onTorn = resolve; });
      showSample(1);
      shotLabel.textContent = 'Photo 2 of 4';
      if (owners.left === 'press' || owners.right === 'press') drop('press');
      press.amount = 0;
      pull.unlock();
      lost = {};
      waiting = { hands: 0, grip: 0 };
      struggled = false;
      lastActive = performance.now();
      phase = 'pulling';
      if (mode === 'touch' && document.activeElement === title) hold.focus({ preventScroll: true });
      await torn;
      if (current !== run) return;
      await wait(art.readableAfter + reactionAfter);
      if (current !== run) return;
      snap(2);
      await wait(capturedTime);
      if (current !== run) return;

      showSample(3);
      shotLabel.textContent = 'Photo 4 of 4';
      say('Last photo: pose with your fortune!');
      await countdown(current);
      if (current !== run) return;
      snap(3);
      await wait(capturedTime);
      if (current !== run) return;
      const result = { photos, message };
      stop();
      onDone(result);
    } catch (error) {
      if (current === run) fail(error);
    }
  }

  // Forgets everything about the guest: camera, hands, photos and message.
  function stop() {
    run++;
    phase = 'idle';
    cancelAnimationFrame(frame);
    tracker?.close();
    tracker = undefined;
    stream?.getTracks().forEach(item => item.stop());
    stream = undefined;
    video.srcObject = null;
    video.hidden = true;
    backdrop.hidden = true;
    backdrop.getContext('2d').clearRect(0, 0, photoWidth, photoHeight);
    clearCue();
    photos = [];
    options = {};
    pull = undefined;
    owners = { left: null, right: null };
    press = { down: false, amount: 0, since: 0, auto: false };
    message = spoken.textContent = cue.textContent = count.textContent = shotLabel.textContent = '';
    hold.classList.remove('spent');
    touch.classList.remove('spent');
    observer.disconnect();
    art.clear();
    size = undefined;
  }

  const place = event => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  canvas.addEventListener('pointerdown', event => {
    if (phase === 'opened' || !size || event.button) return;
    const point = place(event);
    const { note } = pull;
    if (Math.abs(point.x - note.x) > size.half + 45 || Math.abs(point.y - note.y) > size.tall * 0.5 + 45) return;
    const nearest = point.x < note.x ? 'left' : 'right';
    const side = owners[nearest] ? sides.find(name => !owners[name]) : nearest;
    if (!side) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    take(side, `pointer-${event.pointerId}`, point);
  });
  canvas.addEventListener('pointermove', event => {
    const side = pull && sideOf(`pointer-${event.pointerId}`);
    if (side) pull.move(side, place(event));
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(name, event => { if (pull) drop(`pointer-${event.pointerId}`); });
  }

  let pressed = false;
  hold.addEventListener('pointerdown', event => {
    if (event.button) return;
    pressed = true;
    hold.setPointerCapture(event.pointerId);
    startPress();
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) hold.addEventListener(name, endPress);
  // Long presses must not open the browser's own menu.
  hold.addEventListener('contextmenu', event => event.preventDefault());
  // Screen readers and switch controls send a click with no press, so one click opens the note.
  hold.addEventListener('click', () => {
    if (!pressed && pull && phase !== 'opened') press.auto = true;
    pressed = false;
  });

  const isHoldKey = event => size && (event.target === hold ? ['Space', 'Enter'].includes(event.code)
    : event.code === 'Space' && !event.target.closest?.('button, a, input, select, textarea, dialog'));
  document.addEventListener('keydown', event => {
    if (!isHoldKey(event)) return;
    event.preventDefault();
    if (!event.repeat) startPress();
  });
  document.addEventListener('keyup', event => {
    if (!['Space', 'Enter'].includes(event.code)) return;
    if (isHoldKey(event)) event.preventDefault();
    endPress();
  });
  window.addEventListener('blur', endPress);

  touch.onclick = () => { useTouch(); hold.focus({ preventScroll: true }); };
  leave.onclick = onLeave;

  return { start, stop };
}
