import { SHEET, packRaster, receiptHeight, renderReceipt, templates } from './receipt.js';

const byId = id => document.getElementById(id);
const video = byId('camera');
const demoPreview = byId('demo-preview');
const receipt = byId('receipt');
const status = byId('status');
const printStatus = byId('print-status');
const settingsDialog = byId('settings');
const frames = byId('frames');
const frameList = byId('frame-list');
const available = byId('available-frames');
const printButton = byId('print-button');
const download = byId('download');
const allFrames = templates.map(frame => frame.id);
const defaultSettings = {
  event: 'Receipt Booth', footer: '', frame: 'stamp', frames: allFrames,
  camera: '', seconds: 3, contrast: 1.1, demo: false,
};
const photoWidth = 640;
const photoHeight = 400;
const printPreview = byId('print-receipt');
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

let config = { ...defaultSettings };
try {
  config = { ...config, ...JSON.parse(localStorage.getItem('receipt-booth-settings')) };
} catch {
  // The booth still works if browser storage is unavailable.
}
config.frames = allFrames.filter(id => Array.isArray(config.frames) && config.frames.includes(id));
if (!config.frames.length) config.frames = allFrames;
if (!config.frames.includes(config.frame)) config.frame = config.frames[0];

let printer = { directPrint: false, width: SHEET.width };
let stream;
let photos = [];
let session = 0;
let sessionDate;
let calibration = false;
let printing = false;
let queued = false;
let stage = 'welcome';
let lastAction = Date.now();
let demoPhotos;

function show(next) {
  stage = next;
  for (const panel of ['welcome', 'capture', 'review']) byId(panel).hidden = panel !== next;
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
  queued = false;
  frameList.replaceChildren();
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

async function start() {
  clearSession();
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
  const id = frameList.querySelector(':checked')?.value || config.frame;
  return templates.find(frame => frame.id === id) || templates[0];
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

function buildFramePicker() {
  const visible = templates.filter(frame => config.frames.includes(frame.id));
  frameList.replaceChildren(...visible.map(frame => {
    const label = document.createElement('label');
    label.className = 'frame-card';
    const input = Object.assign(document.createElement('input'), {
      type: 'radio', name: 'frame', value: frame.id, checked: frame.id === config.frame,
    });
    input.setAttribute('aria-label', frame.name);
    const thumbnail = document.createElement('canvas');
    thumbnail.setAttribute('aria-hidden', 'true');
    render(thumbnail, frame, .25);
    const title = document.createElement('span');
    title.textContent = frame.name;
    const selected = document.createElement('span');
    selected.className = 'selected';
    selected.textContent = '✓ Selected';
    selected.setAttribute('aria-hidden', 'true');
    label.append(thumbnail, title, selected, input);
    return label;
  }));
}

function showReview() {
  show('review');
  byId('review-title').textContent = calibration ? 'Calibration strip' : 'Choose your frame';
  byId('review-hint').hidden = calibration;
  frames.hidden = calibration;
  byId('retake').hidden = calibration;
  if (!calibration) buildFramePicker();
  printButton.textContent = printer.directPrint ? 'Print receipt' : 'Print…';
  printButton.disabled = false;
  frames.disabled = false;
  prepareDownload();
  (frameList.querySelector(':checked') || printButton).focus();
}

async function print() {
  if (printing || queued || stage !== 'review') return;
  printing = true;
  printButton.disabled = true;
  frames.disabled = true;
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
      queued = true;
      printStatus.textContent = 'Receipt queued. Check the printer for your strip.';
    }
  } catch (error) {
    if (current === session) printStatus.textContent = `Print failed. ${error.message}`;
  } finally {
    printing = false;
    printButton.disabled = queued;
    frames.disabled = queued;
    lastAction = Date.now();
  }
}

function applySettings() {
  byId('event-heading').textContent = config.event;
  byId('printer-status').textContent = printer.directPrint ? 'Local printer queue configured' : 'Printing uses your browser’s print dialog';
  const sample = byId('sample-receipt');
  const frame = templates.find(template => template.id === config.frame);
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
    const frame = templates.find(template => template.id === input.value);
    return new Option(frame.name, frame.id);
  }));
  if (checked.some(input => input.value === current)) choice.value = current;
}

byId('settings-button').onclick = async () => {
  byId('event-name').value = config.event;
  byId('event-footer').value = config.footer;
  byId('seconds').value = config.seconds;
  byId('contrast').value = config.contrast;
  byId('demo').checked = config.demo;
  available.replaceChildren(...templates.map(frame => {
    const label = document.createElement('label');
    label.className = 'check';
    label.append(Object.assign(document.createElement('input'), {
      type: 'checkbox', value: frame.id, checked: config.frames.includes(frame.id),
    }), frame.name);
    return label;
  }));
  updateDefaultFrame();
  byId('default-frame').value = config.frame;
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
for (const id of ['start', 'retake']) byId(id).onclick = start;
for (const id of ['cancel', 'done']) byId(id).onclick = reset;
frames.onchange = prepareDownload;
printButton.onclick = print;
for (const event of ['pointerdown', 'keydown', 'wheel']) {
  document.addEventListener(event, () => { lastAction = Date.now(); }, { passive: true });
}
setInterval(() => {
  if (stage === 'review' && !printing && Date.now() - lastAction > 120000) reset();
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
