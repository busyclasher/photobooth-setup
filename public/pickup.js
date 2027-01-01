// The page a guest opens from the QR code. The photo is unlocked here, on their phone.
import { unlock } from './locker.js';

const byId = id => document.getElementById(id);
const status = byId('pickup-status');
const retry = byId('pickup-retry');

async function load() {
  retry.hidden = true;
  status.textContent = 'Getting your photo…';
  const [id, key] = location.hash.slice(1).split('.');
  if (!id || !key) {
    status.textContent = 'This link isn’t complete. Scan the QR code at the booth again.';
    return;
  }
  try {
    const response = await fetch(`/api/photo?id=${encodeURIComponent(id)}`);
    if (response.status === 404) {
      status.textContent = 'This link has expired. Photos are only kept for a short time.';
      return;
    }
    if (!response.ok) throw new Error('Download failed.');
    const buffer = await response.arrayBuffer();
    const opened = await unlock(buffer, key).catch(() => null);
    if (!opened) {
      status.textContent = 'This link doesn’t match the photo. Scan the QR code at the booth again.';
      return;
    }
    show(opened);
  } catch {
    status.textContent = 'Your photo couldn’t be loaded. Check your connection, then try again.';
    retry.hidden = false;
  }
}

function show({ details, photo }) {
  document.documentElement.dataset.theme = details.theme === 'classic' ? 'classic' : 'callbridge';
  document.title = `Your photo from ${details.event}`;
  status.textContent = details.event;
  const image = byId('pickup-photo');
  const save = byId('pickup-save');
  image.src = save.href = URL.createObjectURL(photo);
  if (details.message) image.alt = `Your photo receipt. Your message: ${details.message}`;
  save.download = 'photo-booth.jpg';
  const file = new File([photo], 'photo-booth.jpg', { type: 'image/jpeg' });
  const share = byId('pickup-share');
  share.hidden = !navigator.canShare?.({ files: [file] });
  share.onclick = () => navigator.share({ files: [file] }).catch(() => {});
  byId('pickup-ready').hidden = false;
}

retry.onclick = load;
// Scanning a second code can reuse this tab, which only changes the part after #.
window.addEventListener('hashchange', () => location.reload());
load();
