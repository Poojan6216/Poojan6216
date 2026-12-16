// Shared building blocks: fonts (embedded, subset, measured), the Card class with its animation
// helpers, and small utilities.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import * as fontkit from 'fontkit';
import subsetFont from 'subset-font';

const NM = join(import.meta.dirname, '../../node_modules/@fontsource');

// One superfamily, IBM Plex: Sans for everything you read, Mono for figures that roll or line up.
const plex = (kind, weights) =>
  Object.fromEntries(weights.map((w) => [`${w}n`, `ibm-plex-${kind}/files/ibm-plex-${kind}-latin-${w}-normal.woff2`]));
const FONTS = {
  sans: {
    family: 'PX',
    stack: "PX,'IBM Plex Sans',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif",
    files: plex('sans', [300, 400, 500, 600, 700]),
  },
  mono: {
    family: 'PXM',
    stack: "PXM,'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace",
    files: plex('mono', [400, 500, 600]),
  },
};
const CLASS = { sans: 'fi', mono: 'fm' };

const faces = new Map();
function face(font, weight, italic) {
  const key = `${font}:${weight}${italic ? 'i' : 'n'}`;
  if (!faces.has(key)) {
    const file = FONTS[font].files[`${weight}${italic ? 'i' : 'n'}`];
    if (!file) throw new Error(`No ${font} font file for weight ${weight}${italic ? ' italic' : ''}`);
    const buf = readFileSync(join(NM, file));
    faces.set(key, { key, font, weight, italic, buf, fk: fontkit.create(buf) });
  }
  return faces.get(key);
}

// Width of a run of text in px, from the font's own advance widths (kerning included).
export function measure(str, { font = 'sans', size = 16, weight = 400, italic = false, ls = 0 } = {}) {
  const f = face(font, weight, italic).fk;
  const run = f.layout(String(str));
  return (run.advanceWidth / f.unitsPerEm) * size + Math.max(0, [...String(str)].length - 1) * ls;
}

// Word-wrap to a pixel width.
export function wrap(text, maxWidth, style) {
  const lines = [];
  let cur = '';
  for (const word of String(text).split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && measure(next, style) > maxWidth) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

export const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const num = (v) => +(+v).toFixed(2);

export const shortHash = (text) => createHash('sha1').update(text).digest('hex').slice(0, 7);

// Deterministic PRNG, so a re-render with the same inputs produces the same bytes (no empty daily commits).
export function seeded(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const bucket = (t) => Math.round(t * 20) / 20;
const SHOWN = 'opacity:1;transform:none';
const EASE = 'cubic-bezier(.2,.7,.2,1)';

// One SVG card. Two kinds of motion:
//  - once(): an entrance that plays one time and then rests (used for all text, so it stays readable);
//  - loop helpers (pop, flash, draw, anim): accents on the card's own cycle of D seconds, all in sync.
// Every element's resting state is its finished state, which is also what reduced motion shows.
export class Card {
  constructor({ w, h, theme, cycle = 14 }) {
    this.w = w;
    this.h = h;
    this.t = theme;
    this.D = cycle;
    this.glyphs = new Map();
    this.rules = new Map();
  }

  #record(font, weight, italic, str) {
    const k = face(font, weight, italic).key;
    if (!this.glyphs.has(k)) this.glyphs.set(k, new Set());
    for (const ch of str) this.glyphs.get(k).add(ch);
  }

  #attrs(font, weight, italic, fill) {
    const a = [];
    if (weight !== 400) a.push(`font-weight="${weight}"`);
    if (italic) a.push('font-style="italic"');
    if (fill) a.push(`fill="${fill}"`);
    return a;
  }

  text(x, y, str, { font = 'sans', size = 16, weight = 400, italic = false, fill, anchor, ls, cls } = {}) {
    str = String(str);
    this.#record(font, weight, italic, str);
    const a = [`x="${num(x)}"`, `y="${num(y)}"`, `font-size="${size}"`, ...this.#attrs(font, weight, italic, fill ?? this.t.text)];
    if (anchor) a.push(`text-anchor="${anchor}"`);
    if (ls) a.push(`letter-spacing="${ls}"`);
    a.push(`class="${[CLASS[font], cls].filter(Boolean).join(' ')}"`);
    return `<text ${a.join(' ')}>${esc(str)}</text>`;
  }

  // One line in several styles: runs = [{ text, font, weight, italic, fill }].
  rich(x, y, runs, { size = 16, anchor, cls } = {}) {
    const spans = runs.map(({ text, font = 'sans', weight = 400, italic = false, fill }) => {
      this.#record(font, weight, italic, text);
      const a = [`class="${CLASS[font]}"`, ...this.#attrs(font, weight, italic, fill ?? this.t.text)];
      return `<tspan ${a.join(' ')}>${esc(text)}</tspan>`;
    });
    const a = [`x="${num(x)}"`, `y="${num(y)}"`, `font-size="${size}"`];
    if (anchor) a.push(`text-anchor="${anchor}"`);
    if (cls) a.push(`class="${cls}"`);
    return `<text ${a.join(' ')}>${spans.join('')}</text>`;
  }

  #rule(key, make) {
    if (!this.rules.has(key)) this.rules.set(key, make(`k${this.rules.size.toString(36)}`));
    return this.rules.get(key).name;
  }

  // Entrance: hidden until `t`, then eases to its finished state and stays there.
  once(t, { from = 'opacity:0;transform:translateY(14px)', dur = 0.8, origin = 'center', ease = EASE } = {}) {
    t = bucket(t);
    return this.#rule(JSON.stringify(['once', t, from, dur, origin, ease]), (name) => ({
      name,
      css: `.${name}{animation:${name} ${dur}s ${ease} ${t}s 1 both;transform-box:fill-box;transform-origin:${origin}}@keyframes ${name}{from{${from}}to{${SHOWN}}}`,
    }));
  }

  // Looping keyframes on the card's cycle, from [[seconds, css], ...].
  anim(frames, { base = '', origin = 'center', ease = EASE } = {}) {
    const fr = frames.map(([t, css]) => [Math.min(this.D, Math.max(0, bucket(t))), css]);
    const pct = (t) => `${num((t / this.D) * 100)}%`;
    return this.#rule(JSON.stringify(['loop', fr, base, origin, ease]), (name) => ({
      name,
      css:
        `.${name}{animation:${name} ${this.D}s ${ease} infinite;transform-box:fill-box;transform-origin:${origin};${base}}` +
        `@keyframes ${name}{${fr.map(([t, css]) => `${pct(t)}{${css}}`).join('')}}`,
    }));
  }

  // Shown from tIn to tOut of every cycle. At rest it is shown.
  pop(tIn, tOut, hidden = 'opacity:0;transform:scale(.4)', dur = 0.35) {
    return this.anim([[0, hidden], [tIn, hidden], [tIn + dur, SHOWN], [tOut, SHOWN], [tOut + 0.35, hidden], [this.D, hidden]]);
  }

  // Shown only inside the given windows. At rest it is hidden.
  flash(windows, fade = 0.25) {
    const fr = [[0, 'opacity:0']];
    for (const [a, b] of windows) fr.push([a, 'opacity:0'], [a + fade, 'opacity:1'], [b, 'opacity:1'], [b + fade, 'opacity:0']);
    fr.push([this.D, 'opacity:0']);
    return this.anim(fr, { base: 'opacity:0' });
  }

  // A stroke (pathLength="1" stroke-dasharray="1 2") that draws itself at tIn and un-draws at tOut.
  // Hidden is an offset just past 1, so rounding never leaves a stub of dash at the start.
  draw(tIn, tOut, dur = 0.6) {
    const hidden = 'stroke-dashoffset:1.02';
    return this.anim(
      [
        [0, hidden],
        [tIn, hidden],
        [tIn + dur, 'stroke-dashoffset:0'],
        [tOut, 'stroke-dashoffset:0'],
        [tOut + 0.4, hidden],
        [this.D, hidden],
      ],
      { ease: 'cubic-bezier(.6,0,.3,1)' },
    );
  }

  async svg(body, label) {
    const fontCss = await Promise.all(
      [...this.glyphs].map(async ([key, set]) => {
        const f = faces.get(key);
        const sub = await subsetFont(f.buf, [...set].join(''), { targetFormat: 'woff2' });
        return `@font-face{font-family:${FONTS[f.font].family};font-weight:${f.weight};font-style:${f.italic ? 'italic' : 'normal'};src:url(data:font/woff2;base64,${sub.toString('base64')}) format('woff2')}`;
      }),
    );
    const css = [
      ...fontCss,
      ...Object.entries(CLASS).map(([font, cls]) => `.${cls}{font-family:${FONTS[font].stack}}`),
      'text{white-space:pre;font-kerning:normal}',
      ...[...this.rules.values()].map((r) => r.css),
      '@media (prefers-reduced-motion:reduce){*{animation:none!important}}',
    ].join('');
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}" role="img" aria-label="${esc(label)}">` +
      `<title>${esc(label)}</title><style>${css}</style>${body}</svg>`
    );
  }
}

// The frame every section card shares: a white (or espresso) panel, a short label in the accent
// colour, and a hairline rule that draws out from it.
export function frame(c, label, { right, sample = false } = {}) {
  const { t } = c;
  let s = `<rect x="1" y="1" width="${c.w - 2}" height="${c.h - 2}" rx="18" fill="${t.bg}" stroke="${t.border}" stroke-width="1.5"/>`;
  if (!label) return s;
  const style = { size: 16, weight: 600 };
  s += c.text(40, 51, label, { ...style, fill: t.accent, cls: c.once(0.1, { from: 'opacity:0' }) });
  const ruleX = 40 + measure(label, style) + 18;
  const note = sample ? 'Sample data' : right;
  const noteStyle = { size: 14 };
  const ruleEnd = c.w - 40 - (note ? measure(note, noteStyle) + 18 : 0);
  s += `<rect x="${num(ruleX)}" y="45" width="${num(Math.max(0, ruleEnd - ruleX))}" height="1" fill="${t.border}" class="${c.once(0.2, { from: 'transform:scaleX(0)', dur: 1.2, origin: 'left center' })}"/>`;
  if (note) s += c.text(c.w - 40, 51, note, { ...noteStyle, fill: t.text2, anchor: 'end', cls: c.once(0.5, { from: 'opacity:0' }) });
  return s;
}
