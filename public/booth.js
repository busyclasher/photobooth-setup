const byId = id => document.getElementById(id);
const video = byId('camera');
const demoPreview = byId('demo-preview');
const receipt = byId('receipt');
const status = byId('status');
const settingsDialog = byId('settings');
const frames = byId('frames');
const printButton = byId('print-button');
const download = byId('download');
const photoWidth = 640;
const photoHeight = 400;
const defaults = { event: 'Receipt Booth', frame: 'stamp', camera: '', seconds: 3, contrast: 1.1, demo: false };
let config = { ...defaults };
try {
  config = { ...config, ...JSON.parse(localStorage.getItem('receipt-booth-settings')) };
} catch {
  // The booth still works if browser storage is unavailable.
}
let printer = { directPrint: false, width: 576, height: 1200 };
let stream;
let photos = [];
let session = 0;
let calibration = false;
let printing = false;
let queued = false;
let stage = 'welcome';
let lastAction = Date.now();

function show(next) {
  stage = next;
  for (const panel of ['welcome', 'capture', 'review']) byId(panel).hidden = panel !== next;
  byId('settings-button').hidden = next !== 'welcome';
  status.textContent = '';
  lastAction = Date.now();
}

function stopCamera() {
  stream?.getTracks().forEach(track => track.stop());
  stream = undefined;
  video.srcObject = null;
}

function reset() {
  session++;
  stopCamera();
  photos = [];
  calibration = false;
  queued = false;
  receipt.getContext('2d').clearRect(0, 0, receipt.width, receipt.height);
  download.removeAttribute('href');
  demoPreview.getContext('2d').clearRect(0, 0, photoWidth, photoHeight);
  show('welcome');
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function demoImage(shot) {
  const canvas = document.createElement('canvas');
  canvas.width = photoWidth;
  canvas.height = photoHeight;
  const context = canvas.getContext('2d');
  const light = context.createLinearGradient(0, 0, photoWidth, photoHeight);
  light.addColorStop(0, '#eee0cd');
  light.addColorStop(1, '#776b60');
  context.fillStyle = light;
  context.fillRect(0, 0, photoWidth, photoHeight);
  const x = 278 + shot * 24;
  context.fillStyle = '#40352d';
  context.beginPath();
  context.ellipse(x, 410, 143, 153, 0, 0, 2 * Math.PI);
  context.fill();
  context.beginPath();
  context.ellipse(x, 150, 85, 105, 0, 0, 2 * Math.PI);
  context.fill();
  context.fillStyle = '#c8a890';
  context.beginPath();
  context.ellipse(x, 176, 69, 85, 0, 0, 2 * Math.PI);
  context.fill();
  context.fillStyle = '#352922';
  for (const eye of [x - 24, x + 24]) {
    context.beginPath();
    context.arc(eye, 161, 6, 0, 2 * Math.PI);
    context.fill();
  }
  context.beginPath();
  context.arc(x, 196, 20, 0.15, Math.PI - 0.15);
  context.lineWidth = 5;
  context.strokeStyle = '#352922';
  context.stroke();
  return canvas;
}

function cameraPhoto() {
  if (video.readyState < 2) throw new Error('The camera stopped. Reconnect it and try again.');
  const canvas = document.createElement('canvas');
  canvas.width = photoWidth;
  canvas.height = photoHeight;
  const scale = Math.max(photoWidth / video.videoWidth, photoHeight / video.videoHeight);
  const cropWidth = photoWidth / scale;
  const cropHeight = photoHeight / scale;
  const context = canvas.getContext('2d');
  context.translate(photoWidth, 0);
  context.scale(-1, 1);
  context.drawImage(video, (video.videoWidth - cropWidth) / 2, (video.videoHeight - cropHeight) / 2,
    cropWidth, cropHeight, 0, 0, photoWidth, photoHeight);
  return canvas;
}

async function start() {
  reset();
  const current = session;
  show('capture');
  video.hidden = config.demo;
  demoPreview.hidden = !config.demo;
  byId('count').textContent = config.demo ? '' : 'Opening camera…';
  byId('shot').textContent = '';
  try {
    if (!config.demo) {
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
          status.textContent = 'Camera disconnected. Reconnect it or switch to demo mode in Operator settings.';
        }
      });
      video.srcObject = stream;
      await video.play();
    }
    for (let shot = 0; shot < 4; shot++) {
      if (current !== session) return;
      byId('shot').textContent = `Pose ${shot + 1} of 4`;
      const sample = config.demo ? demoImage(shot) : null;
      if (sample) demoPreview.getContext('2d').drawImage(sample, 0, 0);
      for (let remaining = config.seconds; remaining > 0; remaining--) {
        if (current !== session) return;
        byId('count').textContent = remaining;
        await wait(1000);
      }
      if (current !== session) return;
      photos.push(sample || cameraPhoto());
    }
    stopCamera();
    frames.querySelector('[value="' + config.frame + '"]').checked = true;
    showReview();
  } catch (error) {
    if (current !== session) return;
    reset();
    status.textContent = error.name === 'NotAllowedError'
      ? 'Camera permission is blocked. Allow camera access in your browser, then try again.'
      : 'Camera unavailable. Check the connection or turn on Demo mode in Operator settings.';
  }
}

function showReview() {
  show('review');
  byId('review-title').textContent = calibration ? 'Calibration strip' : 'Choose your frame';
  frames.hidden = calibration;
  byId('retake').hidden = calibration;
  printButton.textContent = printer.directPrint ? 'Print receipt' : 'Open print dialog';
  printButton.disabled = false;
  frames.disabled = false;
  render();
}

function drawPanel(context, photo, x, y, width, height, thermal) {
  context.save();
  if (!thermal) context.filter = 'grayscale(1)';
  context.drawImage(photo, x, y, width, height);
  context.restore();
  if (thermal) dither(context, x, y, width, height);
}

function dither(context, x, y, width, height) {
  const pixels = context.getImageData(x, y, width, height);
  const errors = new Float32Array((width + 2) * 2);
  const row = width + 2;
  for (let j = 0; j < height; j++) {
    const current = (j % 2) * row;
    const next = row - current;
    errors.fill(0, next, next + row);
    for (let i = 0; i < width; i++) {
      const pixel = (j * width + i) * 4;
      const gray = pixels.data[pixel] * .2126 + pixels.data[pixel + 1] * .7152 + pixels.data[pixel + 2] * .0722;
      const adjusted = Math.max(0, Math.min(255, (gray - 128) * config.contrast + 134));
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
  context.putImageData(pixels, x, y);
}

function compose(canvas, thermal) {
  const context = canvas.getContext('2d', { willReadFrequently: thermal });
  const { width, height } = canvas;
  const frame = frames.querySelector(':checked')?.value || config.frame;
  const unit = width / 576;
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date());
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#000';
  context.textAlign = 'center';
  context.font = `bold ${32 * unit}px Georgia`;
  context.fillText(calibration ? 'PRINT CALIBRATION' : config.event, width / 2, 57 * unit, width - 50 * unit);
  context.font = `${17 * unit}px monospace`;
  context.fillText(calibration ? `${printer.width} dots · 80 mm paper` : date, width / 2, 84 * unit);

  if (calibration) {
    context.lineWidth = Math.max(1, 2 * unit);
    context.strokeRect(4 * unit, 4 * unit, width - 8 * unit, height - 8 * unit);
    for (let i = 0; i < 8; i++) {
      const shade = Math.round(255 * i / 7);
      context.fillStyle = `rgb(${shade},${shade},${shade})`;
      context.fillRect((48 + i * 60) * unit, 112 * unit, 60 * unit, 50 * unit);
    }
    if (thermal) {
      dither(context, Math.round(48 * unit), Math.round(112 * unit),
        Math.round(480 * unit), Math.round(50 * unit));
    }
    const photoWidth = Math.round(width * .8);
    const x = Math.round((width - photoWidth) / 2);
    const y = Math.round(200 * unit);
    drawPanel(context, demoImage(1), x, y, photoWidth, Math.round(photoWidth / 1.6), thermal);
  } else {
    const gap = Math.round(19 * unit);
    const top = Math.round(110 * unit);
    const panelWidth = Math.round(Math.min(width * .78, ((height - top - 66 * unit - gap * 3) / 4) * 1.6));
    const panelHeight = Math.round(panelWidth / 1.6);
    const x = Math.round((width - panelWidth) / 2);
    photos.forEach((photo, index) => {
      const y = top + index * (panelHeight + gap);
      context.fillStyle = '#000';
      context.lineWidth = Math.max(1, 2 * unit);
      if (frame === 'film') {
        context.fillRect(x - 22 * unit, y - 5 * unit, panelWidth + 44 * unit, panelHeight + 10 * unit);
        context.fillStyle = '#fff';
        for (const side of [x - 16 * unit, x + panelWidth + 7 * unit]) {
          for (let notch = 10 * unit; notch < panelHeight - 10 * unit; notch += 24 * unit) {
            context.fillRect(side, y + notch, 9 * unit, 12 * unit);
          }
        }
      } else if (frame === 'ticket') {
        context.setLineDash([6 * unit, 4 * unit]);
        context.strokeRect(x - 10 * unit, y - 6 * unit, panelWidth + 20 * unit, panelHeight + 12 * unit);
        context.setLineDash([]);
      } else {
        for (let dot = 0; dot < panelWidth; dot += 10 * unit) {
          context.fillRect(x + dot, y - 6 * unit, 5 * unit, 3 * unit);
          context.fillRect(x + dot, y + panelHeight + 3 * unit, 5 * unit, 3 * unit);
        }
        for (let dot = 0; dot < panelHeight; dot += 10 * unit) {
          context.fillRect(x - 6 * unit, y + dot, 3 * unit, 5 * unit);
          context.fillRect(x + panelWidth + 3 * unit, y + dot, 3 * unit, 5 * unit);
        }
      }
      drawPanel(context, photo, x, y, panelWidth, panelHeight, thermal);
    });
  }
  context.fillStyle = '#000';
  context.fillText(calibration ? 'END OF TEST' : 'KEEP THIS MOMENT', width / 2, height - 24 * unit);
}

function render() {
  receipt.width = printer.width * 2;
  receipt.height = printer.height * 2;
  receipt.style.setProperty('--receipt-width', `${printer.width / 8}mm`);
  compose(receipt, false);
  download.href = receipt.toDataURL('image/png');
  download.download = calibration ? 'calibration-strip.png' : 'photo-receipt.png';
}

async function print() {
  if (printing || queued || stage !== 'review') return;
  printing = true;
  printButton.disabled = true;
  frames.disabled = true;
  const current = session;
  try {
    const thermal = document.createElement('canvas');
    thermal.width = printer.width;
    thermal.height = printer.height;
    compose(thermal, true);
    if (!printer.directPrint) {
      const preview = receipt.getContext('2d');
      preview.imageSmoothingEnabled = false;
      preview.drawImage(thermal, 0, 0, receipt.width, receipt.height);
      try {
        window.print();
      } finally {
        if (current === session) render();
      }
      return;
    }
    const context = thermal.getContext('2d');
    const pixels = context.getImageData(0, 0, thermal.width, thermal.height).data;
    const raster = new Uint8Array(pixels.length / 32);
    for (let pixel = 0; pixel < pixels.length / 4; pixel++) {
      if (pixels[pixel * 4] >= 128) raster[pixel >> 3] |= 128 >> (pixel % 8);
    }
    const response = await fetch('/print', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: raster,
    });
    if (!response.ok) throw new Error((await response.json()).error);
    if (current === session) {
      queued = true;
      status.textContent = 'Receipt queued. Check the printer for your strip.';
    }
  } catch (error) {
    if (current === session) status.textContent = `Print failed. ${error.message}`;
  } finally {
    printing = false;
    printButton.disabled = queued;
    frames.disabled = queued;
  }
}

function applySettings() {
  byId('event-heading').textContent = config.event;
  byId('printer-status').textContent = printer.directPrint ? 'Printer queue configured' : 'Browser printing mode';
}

byId('settings-button').onclick = async () => {
  byId('event-name').value = config.event;
  byId('default-frame').value = config.frame;
  byId('seconds').value = config.seconds;
  byId('contrast').value = config.contrast;
  byId('demo').checked = config.demo;
  settingsDialog.returnValue = '';
  settingsDialog.showModal();
  const camera = byId('camera-choice');
  camera.replaceChildren(new Option('System default', ''));
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    devices.filter(device => device.kind === 'videoinput' && device.deviceId).forEach((device, i) => {
      camera.add(new Option(device.label || `Camera ${i + 1}`, device.deviceId));
    });
  } catch {
    // Demo mode and the default camera choice remain available.
  }
  if (config.camera && !Array.from(camera.options).some(option => option.value === config.camera)) {
    camera.add(new Option('Previously selected camera', config.camera));
  }
  camera.value = config.camera;
};
settingsDialog.addEventListener('close', () => {
  if (settingsDialog.returnValue !== 'save') return;
  config = {
    event: byId('event-name').value.trim() || defaults.event,
    frame: byId('default-frame').value,
    camera: byId('camera-choice').value,
    seconds: Number(byId('seconds').value),
    contrast: Number(byId('contrast').value),
    demo: byId('demo').checked,
  };
  try { localStorage.setItem('receipt-booth-settings', JSON.stringify(config)); } catch {}
  applySettings();
});
byId('calibrate').onclick = () => {
  settingsDialog.close();
  reset();
  calibration = true;
  showReview();
};
for (const id of ['start', 'retake']) byId(id).onclick = start;
for (const id of ['cancel', 'done']) byId(id).onclick = reset;
frames.onchange = render;
printButton.onclick = print;
for (const event of ['pointerdown', 'keydown']) {
  document.addEventListener(event, () => { lastAction = Date.now(); });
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
    applySettings();
  }).catch(() => {});
}
