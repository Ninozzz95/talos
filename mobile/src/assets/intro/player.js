// Approved TALOS V3. The 3D metal is rendered offline. Only the theme-dependent
// light needs to be drawn on this device. No GPU context or video codec required.
import { makeLight, palette } from './light.js';

const LAST = 104;
const SIZE = 560;

export function pose(index) {
  const t = index / LAST;
  const yaw = (-12 + 22 * t * t * (3 - 2 * t)) * Math.PI / 180;
  const c = +Math.fround(Math.cos(yaw)).toFixed(7);
  const s = +Math.fround(Math.sin(yaw)).toFixed(7);
  return [c, 0, -s, 0, 1, 0, s, 0, c];
}

// Concatenated lossless copies of the preview's WebPs. RIFF has a little-endian
// payload size at byte 4. Subarray views keep one compressed buffer, not 105 copies.
export function frames(buffer) {
  const header = new DataView(buffer);
  const result = [];
  let offset = 0;
  while (offset + 12 <= buffer.byteLength && result.length <= LAST) {
    if (header.getUint32(offset) !== 0x52494646 || header.getUint32(offset + 8) !== 0x57454250) break;
    const length = header.getUint32(offset + 4, true) + 8;
    if (length < 12 || offset + length > buffer.byteLength) break;
    result.push(new Uint8Array(buffer, offset, length));
    offset += length;
  }
  if (offset !== buffer.byteLength || result.length !== LAST + 1) throw new Error('Invalid intro frames');
  return result;
}

// Use the very same HTMLImageElement sampling as the approved preview.
// drawImage(ImageBitmap, ...) produces different alpha edges when downscaled.
// A local data URL also keeps the desktop's existing img-src policy intact.
async function decode(bytes) {
  const image = new Image();
  image.decoding = 'async';
  image.src = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([bytes], { type: 'image/webp' }));
  });
  await image.decode();
  return image;
}

function layer(width) {
  const node = document.createElement('canvas');
  node.width = node.height = width;
  return node;
}

export async function play(root, signal, duration, started) {
  const host = root.matches('[data-talos-glyph]') ? root : root.querySelector('[data-talos-glyph]');
  if (!host) return;
  const response = await fetch(new URL('./poses.bin', import.meta.url), { signal });
  if (!response.ok) return;
  const clips = frames(await response.arrayBuffer());
  if (signal.aborted) return;

  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const model = layer(Math.min(740, Math.max(108, Math.round(host.offsetWidth * devicePixelRatio * 1.08))));
  const ctx = model.getContext('2d');
  if (!ctx) return;
  model.dataset.model = '';
  const halo = layer(SIZE), light = layer(SIZE);
  const illuminate = makeLight(halo, light);
  let accent = palette(host);
  const theme = new MutationObserver(() => { accent = palette(host); });
  const ready = new Map();
  const pending = new Set();
  let current = -1, raf = 0;

  // Decode a short window ahead. Superseded frames are released even if they
  // finish decoding after the overlay was dismissed or a slow frame was skipped.
  async function prepare(i) {
    if (i > LAST || ready.has(i) || pending.has(i) || signal.aborted) return;
    pending.add(i);
    try {
      const image = await decode(clips[i]);
      if (signal.aborted || i <= current) image.removeAttribute('src');
      else ready.set(i, image);
    } finally {
      pending.delete(i);
    }
  }

  function paint(index, progress) {
    const image = ready.get(index);
    if (image && current !== index) {
      ctx.clearRect(0, 0, model.width, model.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, 0, 0, model.width, model.height);
      current = index;
    }
    if (current >= 0) illuminate(progress, pose(current), accent);
  }

  function dispose() {
    cancelAnimationFrame(raf);
    theme.disconnect();
    if (ready.has(LAST) && host.isConnected) paint(LAST, 1);
    for (const image of ready.values()) image.removeAttribute('src');
    ready.clear();
  }
  signal.addEventListener('abort', dispose, { once: true });
  await Promise.all(media.matches ? [prepare(LAST)] : [prepare(0), prepare(1), prepare(LAST)]);
  if (signal.aborted) return;
  theme.observe(document.documentElement, {
    attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-theme-mode', 'data-talos-theme'],
  });

  let origin;
  function tick(now) {
    if (origin === undefined) {
      origin = now;
      started();
    }
    const progress = media.matches ? 1 : Math.min(1, (now - origin) / duration);
    const wanted = Math.round(progress * LAST);
    // At low refresh rates use the newest available pose, even if its own
    // presentation time has just passed. Never wait for a particular frame.
    let latest = current;
    for (const i of ready.keys()) if (i <= wanted && i > latest) latest = i;
    paint(latest, progress);
    for (const [i, image] of ready) {
      if (i <= current && i !== LAST) { image.removeAttribute('src'); ready.delete(i); }
    }
    if (!model.parentNode && current >= 0) host.replaceChildren(model, halo, light);
    if (progress === 1) return;
    for (let i = Math.max(current + 1, wanted); i <= wanted + 2 && pending.size < 3; i++) {
      // A missed frame keeps the last good pose, with the light still aligned to it.
      prepare(i).catch(() => {});
    }
    raf = requestAnimationFrame(tick);
  }
  raf = requestAnimationFrame(tick);
}
