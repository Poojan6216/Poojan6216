// Photo -> tone grid for the halftone portrait. Each cell is -1 (background, no dot) or a brightness
// from 0 (darkest part of the subject) to 1 (brightest).
import { existsSync } from 'node:fs';
import sharp from 'sharp';

export async function portrait(file, { size = 56, crop = null, bgThreshold = 60, bgStep = 14 } = {}) {
  if (!existsSync(file)) return null;
  const upright = await sharp(file).rotate().png().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = upright.info;

  // Default crop: the largest centred square, nudged up because portraits put the face high.
  // config.avatar.crop overrides it with fractions of the photo: { left, top, size }.
  const side = Math.min(W, H, Math.round(Math.min(W, H) * (crop?.size ?? 1)));
  const left = Math.min(W - side, Math.max(0, Math.round(crop?.left != null ? crop.left * W : (W - side) / 2)));
  const top = Math.min(H - side, Math.max(0, Math.round(crop?.top != null ? crop.top * H : (H - side) * 0.2)));

  const cropped = sharp(upright.data).extract({ left, top, width: side, height: side });
  const { data } = await cropped.clone().resize(size, size, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  // Brightness comes from a locally contrast-enhanced copy, so features survive the drop to a few dots.
  // The contrast pass runs at full resolution in its own pipeline: sharp would otherwise apply it
  // after the resize, where a small grid is narrower than its window.
  const tile = Math.max(8, Math.round(side / 8));
  const enhanced = await cropped.clone().greyscale().clahe({ width: tile, height: tile, maxSlope: 3 }).png().toBuffer();
  const { data: grey } = await sharp(enhanced).resize(size, size, { kernel: 'lanczos3' }).greyscale().raw().toBuffer({ resolveWithObject: true });

  const n = size * size;
  const px = (i) => [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const onEdge = (i) => i < size || i >= n - size || i % size === 0 || i % size === size - 1;

  // Background: grow in from the edges through pixels that are close to their neighbour (so a soft
  // gradient on the wall is followed) and not far from the typical edge colour.
  const edge = [...Array(n).keys()].filter(onEdge).map(px);
  const bgc = [0, 1, 2].map((ch) => edge.map((p) => p[ch]).sort((a, b) => a - b)[edge.length >> 1]);
  const bg = new Uint8Array(n);
  const stack = [...Array(n).keys()].filter((i) => onEdge(i) && dist(px(i), bgc) < bgThreshold);
  stack.forEach((i) => (bg[i] = 1));
  while (stack.length) {
    const i = stack.pop();
    const x = i % size;
    for (const j of [i - size, i + size, x > 0 ? i - 1 : -1, x < size - 1 ? i + 1 : -1]) {
      if (j >= 0 && j < n && !bg[j] && dist(px(j), px(i)) < bgStep && dist(px(j), bgc) < bgThreshold) {
        bg[j] = 1;
        stack.push(j);
      }
    }
  }

  // Edge pixels that are half wall, half subject come out bright: drop them to avoid a halo.
  const neighbours = (i) => [i - size, i + size, i % size ? i - 1 : -1, i % size < size - 1 ? i + 1 : -1].filter((j) => j >= 0 && j < n);
  const halo = [...Array(n).keys()].filter((i) => !bg[i] && neighbours(i).some((j) => bg[j]) && dist(px(i), bgc) < bgThreshold * 1.6);
  halo.forEach((i) => (bg[i] = 1));

  // Stretch the subject's brightness over 0..1 (2nd to 98th percentile), so any exposure reads.
  const lum = (i) => grey[i] / 255;
  const subject = [...Array(n).keys()].filter((i) => !bg[i]).map(lum).sort((a, b) => a - b);
  const lo = subject[Math.floor(subject.length * 0.02)] ?? 0;
  const hi = subject[Math.floor(subject.length * 0.98)] ?? 1;
  const tone = [...Array(n).keys()].map((i) => (bg[i] ? -1 : Math.min(1, Math.max(0, (lum(i) - lo) / (hi - lo || 1)))));
  return { size, tone };
}
