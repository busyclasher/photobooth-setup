import { checkCode, drawCode, upload } from './phone-pickup.js';
import { createNoteSession } from './note-session.js';
import { SHEET, callBridgeFrames, messageFrame, packRaster, receiptHeight, renderReceipt, templates } from './receipt.js';

const byId = id => document.getElementById(id);
const video = byId('camera');
const demoPreview = byId('demo-preview');
const receipt = byId('receipt');
const status = byId('status');
const printStatus = byId('print-status');
const settingsDialog = byId('settings');
const gallery = byId('gallery');
const galleryCards = byId('gallery-cards');
const galleryPreview = byId('gallery-canvas');
const galleryFilters = gallery.querySelector('.frame-filters');
const changeFrame = byId('change-frame');
const available = byId('available-frames');
const printButton = byId('print-button');
const download = byId('download');
const allFrames = templates.map(frame => frame.id);
const templateById = new Map([...templates, messageFrame].map(frame => [frame.id, frame]));
const callBridgeFirst = [...new Set([...callBridgeFrames, ...allFrames])];
// Each preset keeps its own event copy and frame choices. Camera, timing and print settings are shared.
const presets = {
  classic: {
    theme: '#f5eee0', reviewTitle: 'Your receipt',
    copy: { event: 'Receipt Booth', tagline: 'Four poses. One receipt.', footer: '', date: '', style: 'poses', frame: 'stamp', frames: allFrames, frameOrder: allFrames },
  },
  callbridge: {
    theme: '#fafafa', reviewTitle: 'Your keepsake',
    copy: { event: 'CallBridge Photo Booth', tagline: 'Four poses. One keepsake.', footer: 'callbridge.sg', date: '', style: 'message', frame: 'conversation', frames: callBridgeFirst, frameOrder: callBridgeFirst },
  },
};
const defaultSettings = {
  preset: 'callbridge', ...presets.callbridge.copy, profiles: {},
  camera: '', seconds: 3, contrast: 1.1, demo: false, flash: true, pickupCode: '',
};
const capturedTime = 1100;
const idleLimit = 180000;
const idleWarning = 60000;
const photoWidth = 640;
const photoHeight = 400;
const printPreview = byId('print-receipt');
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const noFlash = byId('no-flash');
const captured = byId('captured');
const idleBanner = byId('idle-warning');

let config = { ...defaultSettings };
let savedSettings;
try {
  savedSettings = JSON.parse(localStorage.getItem('receipt-booth-settings'));
  // Settings saved before presets or session styles existed keep the classic look and Four poses.
  if (savedSettings) config = { ...config, preset: 'classic', ...presets.classic.copy, ...savedSettings };
} catch {
  // The booth still works if browser storage is unavailable.
}
if (!Object.hasOwn(presets, config.preset)) config.preset = 'classic';
if (!config.profiles || typeof config.profiles !== 'object') config.profiles = {};
for (const profile of Object.values(config.profiles)) if (profile) profile.style ??= 'poses';
const originalFrames = ['stamp', 'film', 'ticket', 'proof', 'news', 'contact'];

function normalizeFrames(copy) {
  const savedFrames = Array.isArray(copy.frames) ? copy.frames : allFrames;
  const frameOrder = [...new Set([
    ...(Array.isArray(copy.frameOrder) ? copy.frameOrder.filter(id => allFrames.includes(id)) : []),
    ...allFrames,
  ])];
  let frames = frameOrder.filter(id => savedFrames.includes(id));
  if (!frames.length) frames = frameOrder;
  const style = copy.style === 'message' ? 'message' : 'poses';
  return { ...copy, style, frameOrder, frames, frame: frames.includes(copy.frame) ? copy.frame : frames[0] };
}

// Settings saved before frame ordering existed gain the gallery that replaced the original six frames.
if (!savedSettings?.frameOrder && savedSettings?.frames?.length === originalFrames.length
  && originalFrames.every(id => savedSettings.frames.includes(id))) {
  config.frames = allFrames.filter(id => !callBridgeFrames.includes(id));
}
config = normalizeFrames(config);

let printer = { directPrint: false, width: SHEET.width };
// The booth on the Mac sends photos to the hosted site, because phones can't open a local address.
let pickupSite = location.origin;
const pickupLinks = new Map();
const phoneDialog = byId('phone-dialog');
let stream;
let photos = [];
let session = 0;
let sessionDate;
let calibration = false;
let printing = false;
const queuedFrames = new Set();
let activeFrame;
let galleryFrom;
let galleryChoice;
let galleryFilter = 'all';
let galleryPortraits = [];
let galleryVisit = 0;
let galleryObserver;
const sampleThumbnails = new Map();
const sessionThumbnails = new Map();
let stage = 'welcome';
let lastAction = Date.now();
let demoPhotos;
let guestMessage = '';
let noteMode = 'hands';
const sampleMessage = 'May your plans make it out of the group chat.';

function show(next) {
  if (stage === 'gallery' && next !== stage) clearGallery();
  stage = next;
  for (const panel of ['welcome', 'gallery', 'capture', 'message', 'review']) byId(panel).hidden = panel !== next;
  byId('settings-button').hidden = next !== 'welcome';
  status.textContent = '';
  printStatus.textContent = '';
  lastAction = Date.now();
}

function eventDate() {
  const chosen = config.date ? new Date(`${config.date}T12:00`) : new Date();
  return dateFormat.format(Number.isNaN(chosen.getTime()) ? new Date() : chosen);
}

function showShot(shot, taken = shot) {
  byId('shot').textContent = `Photo ${shot + 1} of 4`;
  [...byId('shot-progress').children].forEach((bar, index) => bar.classList.toggle('taken', index < taken));
}

function clearCue() {
  captured.textContent = '';
  byId('flash').classList.remove('active');
}

function stopCamera() {
  stream?.getTracks().forEach(track => track.stop());
  stream = undefined;
  video.srcObject = null;
}

function clearSession() {
  session++;
  stopCamera();
  noteSession.stop();
  clearCue();
  photos = [];
  guestMessage = '';
  calibration = false;
  queuedFrames.clear();
  pickupLinks.clear();
  phoneDialog.close();
  byId('phone-code').width = 1;
  activeFrame = undefined;
  sessionThumbnails.clear();
  receipt.width = 1;
  printPreview.width = 1;
  download.removeAttribute('href');
  demoPreview.getContext('2d').clearRect(0, 0, photoWidth, photoHeight);
}

function reset() {
  clearSession();
  noFlash.checked = false;
  show('welcome');
  byId('start').focus();
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function photoCanvas() {
  return Object.assign(document.createElement('canvas'), { width: photoWidth, height: photoHeight });
}

async function loadDemoPhotos() {
  const image = new Image();
  image.src = '/sample-portraits.webp';
  await image.decode();
  return Array.from({ length: 4 }, (_, index) => {
    const canvas = photoCanvas();
    const x = (index % 2) * photoWidth;
    const y = Math.floor(index / 2) * photoHeight;
    canvas.getContext('2d').drawImage(image, x, y, photoWidth, photoHeight, 0, 0, photoWidth, photoHeight);
    return canvas;
  });
}

function getDemoPhotos() {
  demoPhotos ||= loadDemoPhotos().catch(error => {
    demoPhotos = undefined;
    throw error;
  });
  return demoPhotos;
}

function cameraPhoto() {
  if (video.readyState < 2) throw new Error('No camera frame is available.');
  const canvas = photoCanvas();
  const scale = Math.max(photoWidth / video.videoWidth, photoHeight / video.videoHeight);
  const cropWidth = photoWidth / scale;
  const cropHeight = photoHeight / scale;
  const ctx = canvas.getContext('2d');
  ctx.translate(photoWidth, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, (video.videoWidth - cropWidth) / 2, (video.videoHeight - cropHeight) / 2,
    cropWidth, cropHeight, 0, 0, photoWidth, photoHeight);
  return canvas;
}

function messageStyle() {
  return config.style === 'message';
}

// Message for you sessions add their own frame in front of the ones the operator enabled.
function offeredFrames() {
  return messageStyle() ? [messageFrame.id, ...config.frames] : config.frames;
}

function firstFrame() {
  return messageStyle() ? messageFrame.id : config.frame;
}

const noteSession = createNoteSession(byId('message'), {
  onDone(result) {
    photos = result.photos;
    guestMessage = result.message;
    showReview();
  },
  onLeave: reset,
  onError(error) {
    reset();
    status.textContent = cameraProblem(error);
  },
});

async function startMessage(frame, mode) {
  clearSession();
  activeFrame = offeredFrames().includes(frame) ? frame : messageFrame.id;
  noteMode = mode;
  const current = session;
  sessionDate = eventDate();
  show('message');
  let samples;
  if (config.demo) {
    try {
      samples = await getDemoPhotos();
    } catch {
      if (current !== session) return;
      reset();
      status.textContent = demoProblem;
      return;
    }
    if (current !== session) return;
  }
  noteSession.start({ mode, samples, camera: config.camera, seconds: config.seconds, flash: config.flash && !noFlash.checked });
}

const demoProblem = 'Could not load the demo portraits. Check the connection and try again.';
function cameraProblem(error) {
  if (error.name === 'Disconnected') return 'Camera disconnected. Reconnect it or switch to Demo mode.';
  return error.name === 'NotAllowedError'
    ? 'Camera permission is blocked. Allow camera access in your browser, then try again.'
    : 'Camera unavailable. Check the connection or turn on Demo mode in Operator settings.';
}

async function start(frame = firstFrame(), mode = 'hands') {
  if (messageStyle()) return startMessage(frame, mode);
  clearSession();
  activeFrame = config.frames.includes(frame) ? frame : config.frames[0];
  const current = session;
  sessionDate = eventDate();
  show('capture');
  video.hidden = config.demo;
  demoPreview.hidden = !config.demo;
  byId('cancel').focus();
  byId('count').textContent = '';
  byId('camera-status').textContent = config.demo ? '' : 'Opening camera…';
  showShot(0);
  try {
    let samples;
    if (config.demo) {
      samples = await getDemoPhotos();
    } else {
      const selected = config.camera ? { deviceId: { exact: config.camera } } : true;
      const newStream = await navigator.mediaDevices.getUserMedia({ video: selected, audio: false });
      if (current !== session) {
        newStream.getTracks().forEach(track => track.stop());
        return;
      }
      stream = newStream;
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (session === current && stage === 'capture') {
          reset();
          status.textContent = 'Camera disconnected. Reconnect it or switch to Demo mode.';
        }
      });
      video.srcObject = stream;
      await video.play();
    }
    if (current !== session) return;
    byId('camera-status').textContent = '';
    for (let shot = 0; shot < 4; shot++) {
      if (current !== session) return;
      showShot(shot);
      demoPreview.hidden = !config.demo;
      const sample = samples?.[shot];
      if (sample) demoPreview.getContext('2d').drawImage(sample, 0, 0);

      for (let remaining = config.seconds; remaining > 0; remaining--) {
        if (current !== session) return;
        byId('count').textContent = remaining;
        await wait(1000);
      }
      if (current !== session) return;
      const photo = sample || cameraPhoto();
      photos.push(photo);
      byId('count').textContent = '';
      // Hold the shot on screen so the capture is clear without a sound or flash.
      demoPreview.getContext('2d').drawImage(photo, 0, 0);
      demoPreview.hidden = false;
      captured.textContent = 'Captured';
      showShot(shot, shot + 1);
      if (config.flash && !noFlash.checked) byId('flash').classList.add('active');
      await wait(capturedTime);
      if (current !== session) return;
      clearCue();
    }
    if (current !== session) return;
    stopCamera();
    showReview();
  } catch (error) {
    if (current !== session) return;
    reset();
    status.textContent = config.demo ? demoProblem : cameraProblem(error);
  }
}

function selectedFrame() {
  return templateById.get(activeFrame || firstFrame());
}

function render(canvas, frame, scale = 1, thermal = false) {
  renderReceipt(canvas, {
    frame, photos, event: config.event, footer: config.footer, date: sessionDate, message: guestMessage,
    width: Math.round(printer.width * scale),
    height: Math.round(receiptHeight(calibration ? null : frame) * scale),
    contrast: config.contrast, calibration, thermal,
  });
}

function prepareDownload() {
  const frame = selectedFrame();
  render(receipt, frame, Math.ceil(1152 / printer.width));
  const reading = frame === messageFrame ? `. Your message: ${guestMessage}` : '';
  receipt.setAttribute('aria-label', calibration ? 'Calibration strip' : `${frame.name} photo receipt${reading}`);
  download.href = receipt.toDataURL('image/png');
  download.download = calibration ? 'calibration-strip.png' : `photo-receipt-${frame.id}.png`;
}

function clearGallery() {
  galleryVisit++;
  galleryObserver?.disconnect();
  galleryCards.replaceChildren();
  galleryPortraits = [];
  galleryPreview.width = 1;
}

function matchingFrames() {
  const enabled = offeredFrames().map(id => templateById.get(id));
  if (galleryFilter === 'all') return enabled;
  if (galleryFilter === 'event') return enabled.filter(frame => frame.category === 'event');
  const paperHeight = galleryFilter === 'grids' ? SHEET.short : SHEET.tall;
  return enabled.filter(frame => frame.paperHeight === paperHeight);
}

function renderGalleryCanvas(canvas, frame, portraits, width) {
  const scale = width / printer.width;
  renderReceipt(canvas, {
    frame, photos: portraits, event: config.event, footer: config.footer,
    date: galleryFrom === 'review' ? sessionDate : eventDate(),
    message: galleryFrom === 'review' ? guestMessage : sampleMessage,
    width, height: Math.round(frame.paperHeight * scale),
  });
}

function selectGalleryFrame(frame, portraits) {
  galleryChoice = frame.id;
  byId('gallery-frame-name').textContent = frame.name;
  byId('gallery-description').textContent = frame.description;
  galleryPreview.setAttribute('aria-label', `${frame.name} frame preview`);
  renderGalleryCanvas(galleryPreview, frame, portraits, 384);

  for (const card of galleryCards.children) {
    card.setAttribute('aria-pressed', String(card.dataset.frame === frame.id));
  }
}

function showGalleryCards(portraits) {
  galleryObserver?.disconnect();
  const visible = matchingFrames();
  byId('gallery-empty').hidden = visible.length > 0;
  byId('gallery-detail').hidden = visible.length === 0;
  const cache = galleryFrom === 'review' ? sessionThumbnails : sampleThumbnails;
  const visit = galleryVisit;
  const makeThumbnail = card => {
    if (visit !== galleryVisit || !card.isConnected) return;
    const id = card.dataset.frame;
    let thumbnail = cache.get(id);
    if (!thumbnail) {
      thumbnail = document.createElement('canvas');
      thumbnail.setAttribute('aria-hidden', 'true');
      renderGalleryCanvas(thumbnail, templateById.get(id), portraits, 128);
      // Cache only real portraits. Placeholder art can be replaced after loading.
      if (portraits.length) cache.set(id, thumbnail);
    }
    card.querySelector('.card-paper').replaceChildren(thumbnail);
  };
  const cards = visible.map(frame => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'gallery-card';
    card.dataset.frame = frame.id;
    const paper = document.createElement('span');
    paper.className = 'card-paper';
    const name = document.createElement('span');
    name.textContent = frame.name;
    const selection = document.createElement('span');
    selection.className = 'card-selected';
    selection.textContent = '✓ Selected';
    selection.setAttribute('aria-hidden', 'true');
    card.append(paper, name, selection);
    card.onclick = () => selectGalleryFrame(frame, portraits);
    return card;
  });
  galleryCards.replaceChildren(...cards);

  if (typeof IntersectionObserver === 'function') {
    galleryObserver = new IntersectionObserver((entries, observer) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        makeThumbnail(entry.target);
        observer.unobserve(entry.target);
      }
    }, { rootMargin: '140px' });
    cards.forEach(card => galleryObserver.observe(card));
  } else {
    cards.forEach(makeThumbnail);
  }

  const frame = visible.find(frame => frame.id === galleryChoice) || visible[0];
  if (frame) selectGalleryFrame(frame, portraits);
}

async function openGallery(from) {
  galleryFrom = from;
  galleryChoice = from === 'review' ? selectedFrame().id : firstFrame();
  galleryFilter = 'all';
  for (const filter of galleryFilters.querySelectorAll('button')) {
    filter.setAttribute('aria-pressed', String(filter.dataset.category === 'all'));
  }
  show('gallery');
  byId('gallery-title').focus();
  const visit = ++galleryVisit;
  galleryPortraits = from === 'review' ? photos : [];
  byId('gallery-message').textContent = from === 'welcome' ? 'Loading frame previews…' : '';
  showGalleryCards(galleryPortraits);
  if (from === 'review') return;
  try {
    const samples = await getDemoPhotos();
    if (visit !== galleryVisit) return;
    galleryPortraits = samples;
    byId('gallery-message').textContent = '';
    const focusedFrame = document.activeElement?.dataset.frame;
    showGalleryCards(samples);
    if (focusedFrame) galleryCards.querySelector(`[data-frame="${focusedFrame}"]`)?.focus();
  } catch {
    if (visit === galleryVisit) byId('gallery-message').textContent = 'Sample photos unavailable. You can still choose a frame.';
  }
}

function finishGallery(useFrame) {
  if (galleryFrom === 'review') {
    if (useFrame) activeFrame = galleryChoice;
    showReview(changeFrame);
  } else if (useFrame) {
    start(galleryChoice);
  } else {
    show('welcome');
    byId('browse-frames').focus();
  }
}

galleryFilters.onclick = event => {
  const filter = event.target.closest('button[data-category]');
  if (!filter) return;
  galleryFilter = filter.dataset.category;
  for (const button of galleryFilters.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button === filter));
  }
  showGalleryCards(galleryPortraits);
};
byId('browse-frames').onclick = () => openGallery('welcome');
changeFrame.onclick = () => openGallery('review');
byId('gallery-back').onclick = () => finishGallery(false);
byId('use-frame').onclick = () => finishGallery(true);

function printKey() {
  return calibration ? 'calibration' : selectedFrame().id;
}

function showReview(focusTarget) {
  show('review');
  byId('review-title').textContent = calibration ? 'Calibration strip' : presets[config.preset].reviewTitle;
  byId('review-hint').textContent = calibration ? '' : selectedFrame().name;
  changeFrame.hidden = calibration;
  changeFrame.disabled = printing;
  byId('retake').hidden = calibration;
  printButton.textContent = printer.directPrint ? 'Print receipt' : 'Print…';
  printButton.disabled = printing || queuedFrames.has(printKey());
  byId('phone-button').hidden = calibration || !config.pickupCode;
  prepareDownload();
  (focusTarget || (calibration ? printButton : changeFrame)).focus();
}

function showPhoneDialog() {
  const link = pickupLinks.get(printKey());
  const code = byId('phone-code');
  code.hidden = !link;
  if (link) drawCode(code, link);
  byId('phone-title').textContent = link ? 'Scan to get your photo' : 'Get it on your phone';
  byId('phone-note').textContent = link
    ? 'Point your phone’s camera at the code, then save your photo. The link works for 24 hours.'
    : 'We’ll lock your photo and upload it, so only your QR code can open it. The link works for 24 hours.';
  byId('phone-make').hidden = Boolean(link);
  byId('phone-status').textContent = '';
  if (!phoneDialog.open) phoneDialog.showModal();
  byId(link ? 'phone-close' : 'phone-make').focus();
}

async function makePhoneLink() {
  const make = byId('phone-make');
  const current = session;
  const key = printKey();
  make.disabled = true;
  byId('phone-status').textContent = 'Making your QR code…';
  try {
    const link = await upload({
      site: pickupSite, code: config.pickupCode, canvas: receipt,
      details: { event: config.event, theme: config.preset, message: guestMessage },
    });
    if (current !== session) return;
    pickupLinks.set(key, link);
    lastAction = Date.now();
    if (phoneDialog.open && key === printKey()) showPhoneDialog();
  } catch (error) {
    if (current !== session) return;
    byId('phone-status').textContent = error.status === 401
      ? 'Phone pickup isn’t set up right. Ask the booth host for help.'
      : 'That didn’t work. Check the booth’s internet connection, then try again.';
  } finally {
    make.disabled = false;
  }
}

byId('phone-button').onclick = showPhoneDialog;
byId('phone-make').onclick = makePhoneLink;
byId('phone-close').onclick = () => phoneDialog.close();

async function confirmPickupCode() {
  const code = config.pickupCode;
  let text = 'Phone pickup is on.';
  try {
    await checkCode(pickupSite, code);
  } catch (error) {
    text = error.status === 401 ? 'That phone pickup code isn’t right. Check it in Operator settings.'
      : 'Phone pickup can’t be reached. Check the internet connection.';
  }
  if (stage === 'welcome' && code === config.pickupCode) status.textContent = text;
}

async function print() {
  const key = printKey();
  if (printing || queuedFrames.has(key) || stage !== 'review') return;
  printing = true;
  printButton.disabled = true;
  changeFrame.disabled = true;
  const current = session;
  const frame = selectedFrame();
  try {
    render(printPreview, frame, 1, true);
    if (!printer.directPrint) {
      const height = printPreview.height / 8;
      printPreview.style.setProperty('--print-width', `${printer.width / 8}mm`);
      printPreview.style.setProperty('--print-height', `${height}mm`);
      byId('print-page').textContent = `@page { size: 80mm ${height}mm; margin: 0; }`;
      window.print();
      return;
    }

    const response = await fetch('/print', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: packRaster(printPreview),
    });
    if (!response.ok) throw new Error((await response.json()).error);
    if (current === session) {
      queuedFrames.add(key);
      printStatus.textContent = 'Receipt queued. Check the printer for your strip.';
    }
  } catch (error) {
    if (current === session) printStatus.textContent = `Print failed. ${error.message}`;
  } finally {
    printing = false;
    printButton.disabled = queuedFrames.has(printKey());
    changeFrame.disabled = false;
    lastAction = Date.now();
  }
}

function applySettings() {
  sampleThumbnails.clear();
  const callBridge = config.preset === 'callbridge';
  document.documentElement.dataset.theme = config.preset;
  document.querySelector('meta[name="theme-color"]').content = presets[config.preset].theme;
  document.title = config.event;
  byId('classic-mark').hidden = callBridge;
  byId('callbridge-mark').hidden = !callBridge;
  byId('event-heading').textContent = config.event;
  byId('event-heading').classList.toggle('long', config.event.length > 28);
  byId('event-tagline').textContent = config.tagline;
  // The standard tagline describes four poses, so the note's own introduction replaces it.
  byId('event-tagline').hidden = messageStyle() && config.tagline === presets[config.preset].copy.tagline;
  byId('message-intro').hidden = byId('start-touch').hidden = !messageStyle();
  noFlash.closest('label').hidden = !config.flash;
  byId('printer-status').textContent = printer.directPrint ? 'Local printer queue configured' : 'Printing uses your browser’s print dialog';
  const sample = byId('sample-receipt');
  const frame = templateById.get(firstFrame());
  getDemoPhotos().then(portraits => renderReceipt(sample, {
    frame, photos: portraits, event: config.event, footer: config.footer, date: eventDate(), message: sampleMessage,
    width: 288, height: Math.round(receiptHeight(frame) * 288 / printer.width),
  })).catch(() => { sample.closest('figure').hidden = true; });
}

function updateDefaultFrame() {
  const choice = byId('default-frame');
  const current = choice.value;
  const checked = [...available.querySelectorAll(':checked')];
  available.querySelector('input').setCustomValidity(checked.length ? '' : 'Choose at least one frame.');
  choice.replaceChildren(...checked.map(input => {
    const frame = templateById.get(input.value);
    return new Option(frame.name, frame.id);
  }));
  if (checked.some(input => input.value === current)) choice.value = current;
}

function updateOrderButtons() {
  const rows = [...available.children];
  rows.forEach((row, index) => {
    row.querySelector('[data-move="up"]').disabled = index === 0;
    row.querySelector('[data-move="down"]').disabled = index === rows.length - 1;
  });
}

function buildFrameSettings(copy) {
  available.replaceChildren(...copy.frameOrder.map(id => {
    const frame = templateById.get(id);
    const row = document.createElement('li');
    row.dataset.frame = id;
    const label = document.createElement('label');
    label.className = 'check';
    label.append(Object.assign(document.createElement('input'), {
      type: 'checkbox', value: id, checked: copy.frames.includes(id),
    }), frame.name);
    row.append(label);

    for (const direction of ['up', 'down']) {
      const move = document.createElement('button');
      move.type = 'button';
      move.dataset.move = direction;
      move.setAttribute('aria-label', `Move ${frame.name} ${direction}`);
      move.textContent = direction === 'up' ? '↑' : '↓';
      row.append(move);
    }
    return row;
  }));
  updateOrderButtons();
  updateDefaultFrame();
  byId('default-frame').value = copy.frame;
}

let drafts;
let draftPreset;

function fillCopy(copy) {
  byId('event-name').value = copy.event;
  byId('event-tagline-input').value = copy.tagline;
  byId('event-footer').value = copy.footer;
  byId('event-date').value = copy.date;
  byId('session-style').value = copy.style;
  buildFrameSettings(copy);
}

function readCopy() {
  const standard = presets[draftPreset].copy;
  return {
    event: byId('event-name').value.trim() || standard.event,
    tagline: byId('event-tagline-input').value.trim() || standard.tagline,
    footer: byId('event-footer').value.trim(),
    date: byId('event-date').value,
    style: byId('session-style').value,
    frames: [...available.querySelectorAll(':checked')].map(input => input.value),
    frame: byId('default-frame').value,
    frameOrder: [...available.children].map(row => row.dataset.frame),
  };
}

byId('preset').onchange = event => {
  drafts[draftPreset] = readCopy();
  draftPreset = event.target.value;
  fillCopy(normalizeFrames({ ...presets[draftPreset].copy, ...drafts[draftPreset] }));
};

available.onclick = event => {
  const button = event.target.closest('button[data-move]');
  if (!button) return;
  const row = button.closest('li');
  if (button.dataset.move === 'up') row.previousElementSibling?.before(row);
  else row.nextElementSibling?.after(row);
  updateOrderButtons();
  updateDefaultFrame();
  (button.disabled ? row.querySelector('button:not(:disabled)') : button).focus();
};

byId('settings-button').onclick = async () => {
  drafts = { ...config.profiles };
  draftPreset = config.preset;
  byId('preset').value = draftPreset;
  fillCopy(config);
  byId('flash-setting').checked = config.flash;
  byId('seconds').value = config.seconds;
  byId('contrast').value = config.contrast;
  byId('demo').checked = config.demo;
  byId('pickup-code').value = config.pickupCode;
  const camera = byId('camera-choice');
  camera.replaceChildren(new Option('System default', ''));
  if (config.camera) camera.add(new Option('Previously selected camera', config.camera));
  camera.value = config.camera;

  settingsDialog.returnValue = '';
  settingsDialog.showModal();
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    if (!settingsDialog.open) return;
    const current = camera.value;
    const cameras = devices.filter(device => device.kind === 'videoinput' && device.deviceId);
    camera.replaceChildren(new Option('System default', ''), ...cameras.map((device, i) =>
      new Option(device.label || `Camera ${i + 1}`, device.deviceId)));
    if (current && !cameras.some(device => device.deviceId === current)) {
      camera.add(new Option('Previously selected camera', current));
    }
    camera.value = current;
  } catch {
    // Demo mode and the default camera choice remain available.
  }
};

available.onchange = updateDefaultFrame;
settingsDialog.addEventListener('close', () => {
  if (settingsDialog.returnValue !== 'save') return;
  delete drafts[draftPreset];
  config = {
    preset: draftPreset,
    ...readCopy(),
    profiles: drafts,
    flash: byId('flash-setting').checked,
    camera: byId('camera-choice').value,
    seconds: Number(byId('seconds').value),
    contrast: Number(byId('contrast').value),
    demo: byId('demo').checked,
    pickupCode: byId('pickup-code').value.trim(),
  };
  try { localStorage.setItem('receipt-booth-settings', JSON.stringify(config)); } catch {}
  applySettings();
  status.textContent = '';
  if (config.pickupCode) confirmPickupCode();
});
byId('calibrate').onclick = async () => {
  settingsDialog.close();
  reset();
  const current = session;
  const samples = await getDemoPhotos().catch(() => []);
  if (current !== session || stage !== 'welcome') return;
  calibration = true;
  photos = samples.slice(0, 1);
  showReview();
};
byId('start').onclick = () => start();
byId('start-touch').onclick = () => start(undefined, 'touch');
byId('retake').onclick = () => start(selectedFrame().id, noteMode);
for (const id of ['cancel', 'done']) byId(id).onclick = reset;
printButton.onclick = print;
for (const event of ['pointerdown', 'keydown', 'wheel']) {
  document.addEventListener(event, () => { lastAction = Date.now(); }, { passive: true });
}
byId('keep-photos').onclick = () => {
  idleBanner.hidden = true;
  const target = stage === 'gallery' ? byId('gallery-title') : printButton.disabled ? byId('done') : printButton;
  target.focus();
};
setInterval(() => {
  const guestReview = stage === 'review' || (stage === 'gallery' && galleryFrom === 'review');
  const left = idleLimit - (Date.now() - lastAction);
  const warn = guestReview && !printing && left <= idleWarning;
  if (warn && left <= 0) {
    idleBanner.hidden = true;
    reset();
    return;
  }
  // The dialog covers the warning, so it closes. The same code comes back when the guest reopens it.
  if (warn && phoneDialog.open) phoneDialog.close();
  if (warn) byId('idle-seconds').textContent = `${Math.ceil(left / 1000)} s`;
  // Keep the button in place while it has focus so a key press can finish on it.
  if (warn || document.activeElement !== byId('keep-photos')) idleBanner.hidden = !warn;
  byId('idle-message').textContent = warn ? 'Still there? Your photos will clear soon.' : '';
}, 1000);
applySettings();

if (location.protocol === 'http:' && location.hostname === '127.0.0.1') {
  fetch('/settings').then(response => {
    if (!response.ok) throw new Error('Local printer settings unavailable.');
    return response.json();
  }).then(options => {
    printer = options;
    pickupSite = options.pickupSite;
    if (stage === 'review' && !printing) showReview();
    applySettings();
  }).catch(() => {});
}
