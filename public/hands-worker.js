// Finds hands in camera frames, away from the page so the note keeps moving smoothly.
// Everything it loads comes from this booth. Frames are read, then thrown away.
import { HandLandmarker } from '/vendor/mediapipe/vision_bundle.mjs';

const files = {
  wasmLoaderPath: '/vendor/mediapipe/vision_wasm_module_internal.js',
  wasmBinaryPath: '/vendor/mediapipe/vision_wasm_module_internal.wasm',
};
let tracker;

async function open() {
  const options = delegate => ({
    baseOptions: { modelAssetPath: '/vendor/mediapipe/hand_landmarker.task', delegate },
    runningMode: 'VIDEO', numHands: 2,
    minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.4,
  });
  try {
    tracker = await HandLandmarker.createFromOptions(files, options('GPU'));
  } catch {
    tracker = await HandLandmarker.createFromOptions(files, options('CPU'));
  }
}

const ready = open().then(
  () => postMessage({ type: 'ready' }),
  error => postMessage({ type: 'failed', message: String(error?.message || error) }),
);

onmessage = async ({ data }) => {
  await ready;
  let hands = [];
  try {
    if (tracker) hands = tracker.detectForVideo(data.frame, data.time).landmarks;
  } catch (error) {
    postMessage({ type: 'failed', message: String(error?.message || error) });
  }
  data.frame.close();
  postMessage({ type: 'hands', hands });
};
