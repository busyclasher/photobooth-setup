import { SHEET, packRaster, receiptHeight, renderReceipt, templates } from './receipt.js';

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
const templateById = new Map(templates.map(frame => [frame.id, frame]));
const defaultSettings = {
  event: 'Receipt Booth', footer: '', frame: 'stamp', frames: allFrames,
  frameOrder: allFrames, camera: '', seconds: 3, contrast: 1.1, demo: false,
};
const photoWidth = 640;
const photoHeight = 400;
const printPreview = byId('print-receipt');
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

let config = { ...defaultSettings };
let savedSettings;
try {
  savedSettings = JSON.parse(localStorage.getItem('receipt-booth-settings'));
  config = { ...config, ...savedSettings };
} catch {
  // The booth still works if browser storage is unavailable.
}
const originalFrames = ['stamp', 'film', 'ticket', 'proof', 'news', 'contact'];
const savedFrames = Array.isArray(config.frames) ? config.frames : allFrames;
config.frameOrder = [...new Set([
  ...(Array.isArray(config.frameOrder) ? config.frameOrder.filter(id => templateById.has(id)) : []),
  ...allFrames,
])];
const enableAll = !savedSettings?.frameOrder && originalFrames.every(id => savedFrames.includes(id)) && savedFrames.length === originalFrames.length;
config.frames = config.frameOrder.filter(id => enableAll || savedFrames.includes(id));
if (!config.frames.length) config.frames = config.frameOrder;
if (!config.frames.includes(config.frame)) config.frame = config.frames[0];

let printer = { directPrint: false, width: SHEET.width };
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

function show(next) {
  if (stage === 'gallery' && next !== stage) clearGallery();
  stage = next;
  for (const panel of ['welcome', 'gallery', 'capture', 'review']) byId(panel).hidden = panel !== next;
  byId('settings-button').hidden = next !== 'welcome';
  status.textContent = '';
  printStatus.textContent = '';
  lastAction = Date.now();
}

function stopCamera() {
  stream?.getTracks().forEach(track => track.stop());
  stream = undefined;
  video.srcObject = null;
}

function clearSession() {
  session++;
  stopCamera();
  photos = [];
  calibration = false;
  queuedFrames.clear();
  activeFrame = undefined;
  sessionThumbnails.clear();
  receipt.width = 1;
  printPreview.width = 1;
  download.removeAttribute('href');
  demoPreview.getContext('2d').clearRect(0, 0, photoWidth, photoHeight);
}

function reset() {
  clearSession();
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

async function start(frame = config.frame) {
  clearSession();
  activeFrame = config.frames.includes(frame) ? frame : config.frames[0];
  const current = session;
  sessionDate = dateFormat.format(new Date());
  show('capture');
  video.hidden = config.demo;
  demoPreview.hidden = !config.demo;
  byId('cancel').focus();
  byId('count').textContent = config.demo ? '' : 'Opening camera…';
  byId('shot').textContent = 'Pose 1 of 4';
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
    for (let shot = 0; shot < 4; shot++) {
      if (current !== session) return;
      byId('shot').textContent = `Pose ${shot + 1} of 4`;
      const sample = samples?.[shot];
      if (sample) demoPreview.getContext('2d').drawImage(sample, 0, 0);

      for (let remaining = config.seconds; remaining > 0; remaining--) {
        if (current !== session) return;
        byId('count').textContent = remaining;
        await wait(1000);
      }
      if (current !== session) return;
      photos.push(sample || cameraPhoto());
      byId('count').textContent = '';
      byId('flash').classList.add('active');
      await wait(250);
      byId('flash').classList.remove('active');
    }
    if (current !== session) return;
    stopCamera();
    showReview();
  } catch (error) {
    if (current !== session) return;
    reset();
    if (config.demo) status.textContent = 'Could not load the demo portraits. Check the connection and try again.';
    else status.textContent = error.name === 'NotAllowedError'
      ? 'Camera permission is blocked. Allow camera access in your browser, then try again.'
      : 'Camera unavailable. Check the connection or turn on Demo mode in Operator settings.';
  }
}

function selectedFrame() {
  return templateById.get(activeFrame || config.frame);
}

function render(canvas, frame, scale = 1, thermal = false) {
  renderReceipt(canvas, {
    frame, photos, event: config.event, footer: config.footer, date: sessionDate,
    width: Math.round(printer.width * scale),
    height: Math.round(receiptHeight(calibration ? null : frame) * scale),
    contrast: config.contrast, calibration, thermal,
  });
}

function prepareDownload() {
  const frame = selectedFrame();
  render(receipt, frame, Math.ceil(1152 / printer.width));
  receipt.setAttribute('aria-label', calibration ? 'Calibration strip' : `${frame.name} photo receipt`);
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
  const enabled = config.frames.map(id => templateById.get(id));
  if (galleryFilter === 'all') return enabled;
  if (galleryFilter === 'event') return enabled.filter(frame => frame.category === 'event');
  const paperHeight = galleryFilter === 'grids' ? SHEET.short : SHEET.tall;
  return enabled.filter(frame => frame.paperHeight === paperHeight);
}

function renderGalleryCanvas(canvas, frame, portraits, width) {
  const scale = width / printer.width;
  renderReceipt(canvas, {
    frame, photos: portraits, event: config.event, footer: config.footer,
    date: galleryFrom === 'review' ? sessionDate : dateFormat.format(new Date()),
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
  galleryChoice = from === 'review' ? selectedFrame().id : config.frame;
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
  byId('review-title').textContent = calibration ? 'Calibration strip' : 'Your receipt';
  byId('review-hint').textContent = calibration ? '' : selectedFrame().name;
  changeFrame.hidden = calibration;
  changeFrame.disabled = printing;
  byId('retake').hidden = calibration;
  printButton.textContent = printer.directPrint ? 'Print receipt' : 'Print…';
  printButton.disabled = printing || queuedFrames.has(printKey());
  prepareDownload();
  (focusTarget || (calibration ? printButton : changeFrame)).focus();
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
  byId('event-heading').textContent = config.event;
  byId('printer-status').textContent = printer.directPrint ? 'Local printer queue configured' : 'Printing uses your browser’s print dialog';
  const sample = byId('sample-receipt');
  const frame = templateById.get(config.frame);
  getDemoPhotos().then(portraits => renderReceipt(sample, {
    frame, photos: portraits, event: config.event, footer: config.footer, date: dateFormat.format(new Date()),
    width: 288, height: receiptHeight(frame) / 2,
  })).catch(() => { sample.closest('figure').hidden = true; });
}

function updateDefaultFrame() {
  const choice = byId('default-frame');
  const current = choice.value || config.frame;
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

function buildFrameSettings() {
  available.replaceChildren(...config.frameOrder.map(id => {
    const frame = templateById.get(id);
    const row = document.createElement('li');
    row.dataset.frame = id;
    const label = document.createElement('label');
    label.className = 'check';
    label.append(Object.assign(document.createElement('input'), {
      type: 'checkbox', value: id, checked: config.frames.includes(id),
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
  byId('default-frame').value = config.frame;
}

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
  byId('event-name').value = config.event;
  byId('event-footer').value = config.footer;
  byId('seconds').value = config.seconds;
  byId('contrast').value = config.contrast;
  byId('demo').checked = config.demo;
  buildFrameSettings();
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
  config = {
    event: byId('event-name').value.trim() || defaultSettings.event,
    footer: byId('event-footer').value.trim(),
    frames: [...available.querySelectorAll(':checked')].map(input => input.value),
    frame: byId('default-frame').value,
    frameOrder: [...available.children].map(row => row.dataset.frame),
    camera: byId('camera-choice').value,
    seconds: Number(byId('seconds').value),
    contrast: Number(byId('contrast').value),
    demo: byId('demo').checked,
  };
  try { localStorage.setItem('receipt-booth-settings', JSON.stringify(config)); } catch {}
  applySettings();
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
byId('retake').onclick = () => start(selectedFrame().id);
for (const id of ['cancel', 'done']) byId(id).onclick = reset;
printButton.onclick = print;
for (const event of ['pointerdown', 'keydown', 'wheel']) {
  document.addEventListener(event, () => { lastAction = Date.now(); }, { passive: true });
}
setInterval(() => {
  const guestReview = stage === 'review' || (stage === 'gallery' && galleryFrom === 'review');
  if (guestReview && !printing && Date.now() - lastAction > 120000) reset();
}, 1000);
applySettings();

if (location.protocol === 'http:' && location.hostname === '127.0.0.1') {
  fetch('/settings').then(response => {
    if (!response.ok) throw new Error('Local printer settings unavailable.');
    return response.json();
  }).then(options => {
    printer = options;
    if (stage === 'review' && !printing) showReview();
    applySettings();
  }).catch(() => {});
}
