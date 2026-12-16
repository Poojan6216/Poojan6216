// Every card on the profile. Each function returns { svg, alt } for one theme (light or dark).
import { Card, frame, measure, num, seeded, wrap } from './core.mjs';
import { icon } from './icons.mjs';
import { formatDay, formatRange, languageShares, levelFor, localDate, monthName, streaks } from './data.mjs';

const FULL = 1280;
const HALF = 630;

const fmt = (n) => Number(n).toLocaleString('en-US');
const plural = (n, word) => `${fmt(n)} ${word}${n === 1 ? '' : 's'}`;
const GH_LANG = { Python: '#3572A5', TypeScript: '#3178C6', JavaScript: '#F1E05A', Go: '#00ADD8', Rust: '#DEA584', Shell: '#89E051' };

// Largest font size (down to `min`) at which `str` fits in `maxW`.
function fit(str, style, maxW, min = 12) {
  let size = style.size;
  while (size > min && measure(str, { ...style, size }) > maxW) size -= 0.5;
  return size;
}

// A small pulsing "live" dot.
function liveDot(c, x, y, r = 4.5) {
  const ring = (start) =>
    c.anim(
      [
        [0, 'opacity:0;transform:scale(1)'],
        [start, 'opacity:.55;transform:scale(1)'],
        [start + 1.6, 'opacity:0;transform:scale(2.8)'],
        [c.D, 'opacity:0;transform:scale(2.8)'],
      ],
      { base: 'opacity:0' },
    );
  return (
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${c.t.accent}" class="${ring(0)}"/>` +
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${c.t.accent}" class="${ring(c.D / 2)}"/>` +
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${c.t.accent}"/>`
  );
}

// Digits that roll into place like an odometer, every cycle. At rest they show the final number.
let clipSeq = 0;
function odometer(c, x, y, value, { size = 52, fill, tIn = 0.4 } = {}) {
  const str = fmt(value);
  const style = { font: 'mono', size, weight: 600 };
  const cw = measure('0', style);
  const L = Math.round(size * 1.2);
  const id = `od${clipSeq++}`;
  let s = `<clipPath id="${id}"><rect x="${num(x - 2)}" y="${num(y - size * 0.86)}" width="${num(cw * str.length + 4)}" height="${num(size * 1.08)}"/></clipPath><g clip-path="url(#${id})">`;
  let k = 0;
  [...str].forEach((ch, i) => {
    const cx = x + i * cw;
    if (!/\d/.test(ch)) {
      s += c.text(cx, y, ch, { ...style, fill });
      return;
    }
    const d = Number(ch);
    const steps = 10 + d;
    const end = `transform:translateY(-${steps * L}px)`;
    const t0 = tIn + k++ * 0.09;
    const roll = c.anim(
      [
        [0, 'opacity:0;transform:none'],
        [t0, 'opacity:1;transform:none'],
        [t0 + 1.7, `opacity:1;${end}`],
        [c.D - 0.5, `opacity:1;${end}`],
        [c.D - 0.15, `opacity:0;${end}`],
        [c.D, `opacity:0;${end}`],
      ],
      { base: end, ease: 'cubic-bezier(.15,.6,.15,1)' },
    );
    let col = '';
    for (let j = 0; j <= steps; j++) col += c.text(cx, y + j * L, j % 10, { ...style, fill });
    s += `<g class="${roll}">${col}</g>`;
  });
  return `${s}</g>`;
}

// One halftone layer of the portrait. Dot area follows tone, so the finest layer reads as a photo.
function halftone(t, { size, tone }, { x0, y0, box, fine }) {
  const P = box / (size + 0.5);
  const groups = new Map();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = tone[y * size + x];
      if (v < 0) continue;
      // Light mode prints the shadows; dark mode lights the highlights.
      const k = t.mode === 'light' ? 1 - v : v;
      const r = fine ? (P / 2) * 1.18 * Math.sqrt(k) : (P / 2) * (0.22 + 0.72 * Math.sqrt(k));
      if (r < 0.25) continue;
      const fill = fine ? t.ink : k > 0.6 ? t.deep : t.accent;
      const dot = `<circle cx="${(x0 + P / 2 + x * P + (y % 2 ? P / 2 : 0)).toFixed(1)}" cy="${(y0 + P / 2 + y * P).toFixed(1)}" r="${r.toFixed(2)}"/>`;
      groups.set(fill, (groups.get(fill) ?? '') + dot);
    }
  }
  return [...groups].map(([fill, dots]) => `<g fill="${fill}">${dots}</g>`).join('');
}

// The header's status line, as text runs. Repo names show as their project name when the config
// lists one (specunode -> SpecuNode).
function currentWork(cfg, data, t) {
  const now = cfg.now ?? {};
  if (now.pinned) return [{ text: now.pinned, fill: t.text2 }];
  const cur = data.sample ? null : data.current;
  if (!cur) return [{ text: now.fallback ?? 'Building open-source tools', fill: t.text2 }];
  const named = cfg.projects.find((p) => p.repo.split('/')[1].toLowerCase() === cur.repo.toLowerCase());
  const pushed = localDate(cur.pushedAt, cfg.timezone);
  const sameYear = pushed.slice(0, 4) === data.fetchedAt.slice(0, 4);
  return [
    { text: 'Currently working on ', fill: t.text2 },
    { text: named?.name ?? cur.repo, weight: 600 },
    { text: `, last push ${formatDay(pushed, !sameYear)}`, fill: t.text2 },
  ];
}

// 1. Header: the photo resolves from big dots to fine ones, beside the name and a short intro.
export async function header({ cfg, data, theme: t, portraits }) {
  // Lay out the right column first: its length decides the card's height.
  const x0 = 540;
  const colW = FULL - 48 - x0;
  const box = 430;
  const [ox, oy] = [46, 46];
  const bio = wrap(cfg.bio, colW, { size: 18 });
  const bioY = 318;
  const chipY = bioY + (bio.length - 1) * 29 + 26;
  const statusY = Math.max(chipY + 74, oy + box - 4);
  const c = new Card({ w: FULL, h: Math.max(520, statusY + 30), theme: t, cycle: 16 });
  let s = frame(c);

  // Portrait: each layer fades in finer than the last, and the finest one stays. Every cycle it
  // drops back to the big dots and resolves again.
  if (portraits?.length) {
    const n = portraits.length;
    const step = 0.7;
    const last = 0.6 + (n - 1) * step;
    const out = c.D - 1.3;
    portraits.forEach((p, i) => {
      const fine = i === n - 1;
      const enter = 'opacity:0;transform:scale(1.03)';
      const shown = 'opacity:1;transform:none';
      let cls;
      if (i === 0) {
        cls = c.anim([[0, shown], [0.6, shown], [0.9, 'opacity:0'], [out, 'opacity:0'], [out + 0.4, shown], [c.D, shown]], { base: 'opacity:0' });
      } else if (fine) {
        cls = c.anim([[0, enter], [last - 0.1, enter], [last + 0.4, shown], [out, shown], [out + 0.3, 'opacity:0'], [c.D, 'opacity:0']]);
      } else {
        const a = 0.6 + (i - 1) * step;
        cls = c.anim([[0, enter], [a - 0.1, enter], [a + 0.25, shown], [a + step, shown], [a + step + 0.3, 'opacity:0'], [c.D, 'opacity:0']], {
          base: 'opacity:0',
        });
      }
      s += `<g class="${cls}">${halftone(t, p, { x0: ox, y0: oy, box, fine })}</g>`;
    });
  }

  // Right column.
  s += c.rich(x0, 120, [{ text: cfg.role, weight: 600, fill: t.accent }, { text: ` based in ${cfg.location}`, fill: t.text2 }], {
    size: 18,
    cls: c.once(0.3, { from: 'opacity:0' }),
  });
  const nameStyle = { size: 88, weight: 600, ls: -1.5 };
  const nameSize = fit(cfg.name, nameStyle, colW);
  s += `<clipPath id="nm"><rect x="${x0 - 12}" y="${214 - nameSize}" width="${colW + 24}" height="${nameSize * 1.3}"/></clipPath>`;
  s += `<g clip-path="url(#nm)">${c.text(x0 - 3, 214, cfg.name, { ...nameStyle, size: nameSize, cls: c.once(0.45, { from: `transform:translateY(${nameSize}px)`, dur: 1.1 }) })}</g>`;
  s += c.text(x0, 266, cfg.tagline, { size: fit(cfg.tagline, { size: 26 }, colW), cls: c.once(0.9) });
  bio.forEach((line, i) => (s += c.text(x0, bioY + i * 29, line, { size: 18, fill: t.text2, cls: c.once(1.1 + i * 0.1) })));

  let cx = x0;
  cfg.focus.forEach((f, i) => {
    const w = measure(f, { size: 15, weight: 500 }) + 30;
    if (cx + w > x0 + colW) return;
    s +=
      `<g class="${c.once(1.5 + i * 0.08, { from: 'opacity:0;transform:translateY(8px)' })}">` +
      `<rect x="${num(cx)}" y="${chipY}" width="${num(w)}" height="34" rx="17" fill="none" stroke="${t.accent}" stroke-width="1.2"/>` +
      c.text(cx + 15, chipY + 22, f, { size: 15, weight: 500 }) +
      '</g>';
    cx += w + 10;
  });

  // Status line: a pinned line from the config wins; otherwise the repo pushed to most recently.
  const runs = currentWork(cfg, data, t);
  s += liveDot(c, x0 + 5, statusY - 5);
  s += c.rich(x0 + 20, statusY, runs, { size: 15, cls: c.once(2, { from: 'opacity:0' }) });

  const alt = `${cfg.name}, ${cfg.role} based in ${cfg.location}. ${cfg.tagline} ${cfg.bio} ${runs.map((r) => r.text).join('')}.`;
  return { svg: await c.svg(s, alt), alt };
}

// 2. Experience: a timeline that draws itself, milestone by milestone.
export async function journey({ cfg, theme: t }) {
  const items = cfg.journey;
  const c = new Card({ w: FULL, h: 296, theme: t, cycle: 14 });
  let s = frame(c, cfg.sections.journey);
  const [x0, lineY] = [56, 166];
  const colW = (FULL - 2 * x0) / items.length;

  s +=
    `<defs><linearGradient id="tl" x1="0" x2="1"><stop offset="0" stop-color="${t.accent}"/><stop offset=".85" stop-color="${t.accent}"/>` +
    `<stop offset="1" stop-color="${t.accent}" stop-opacity="0"/></linearGradient></defs>` +
    `<rect x="${x0}" y="${lineY - 1}" width="${FULL - 2 * x0}" height="2" fill="url(#tl)" class="${c.once(0.3, { from: 'transform:scaleX(0)', dur: 2, origin: 'left center' })}"/>`;
  // A glint that travels the line every cycle.
  const run = FULL - 2 * x0 - 30;
  const glint = c.anim(
    [
      [0, 'opacity:0;transform:none'],
      [3, 'opacity:0;transform:none'],
      [3.3, 'opacity:1;transform:none'],
      [6.5, `opacity:1;transform:translateX(${run}px)`],
      [6.9, `opacity:0;transform:translateX(${run}px)`],
      [c.D, `opacity:0;transform:translateX(${run}px)`],
    ],
    { base: 'opacity:0', ease: 'cubic-bezier(.45,.05,.55,.95)' },
  );
  s += `<rect x="${x0}" y="${lineY - 2}" width="30" height="4" rx="2" fill="${t.ink}" class="${glint}"/>`;

  items.forEach((it, i) => {
    const x = x0 + i * colW;
    const tIn = 0.5 + i * 0.32;
    s += c.text(x, 136, it.year, { size: 44, weight: 300, fill: t.accent, cls: c.once(tIn) });
    if (i === items.length - 1) s += liveDot(c, x + 7, lineY, 7);
    else s += `<circle cx="${x + 7}" cy="${lineY}" r="7" fill="${t.bg}" stroke="${t.accent}" stroke-width="2" class="${c.once(tIn, { from: 'opacity:0;transform:scale(.2)', dur: 0.5 })}"/>`;
    const maxW = colW - 22;
    s += `<g class="${c.once(tIn + 0.12)}">`;
    s += c.text(x, 212, it.title, { size: fit(it.title, { size: 19, weight: 600 }, maxW), weight: 600 });
    s += c.text(x, 238, it.org, { size: fit(it.org, { size: 16 }, maxW), fill: t.text2 });
    s += c.text(x, 264, it.note, { size: fit(it.note, { size: 13 }, maxW, 10), fill: t.text2 });
    s += '</g>';
  });

  const alt = `Experience: ${items.map((i) => `${i.year}, ${i.title}, ${i.org}`).join('; ')}.`;
  return { svg: await c.svg(s, alt), alt };
}

// 3. Tools, grouped by what they're for, sliding in row by row.
export async function toolkit({ cfg, theme: t }) {
  const groups = cfg.toolkit;
  const [y0, rowH] = [112, 66];
  const c = new Card({ w: FULL, h: y0 + (groups.length - 1) * rowH + 50, theme: t, cycle: 14 });
  let s = frame(c, cfg.sections.toolkit);
  let k = 0;
  groups.forEach((g, gi) => {
    const y = y0 + gi * rowH;
    s += c.text(40, y, g.label, { size: 15, weight: 600, fill: t.text2, cls: c.once(0.3 + gi * 0.2, { from: 'opacity:0' }) });
    if (gi < groups.length - 1) {
      s += `<rect x="40" y="${y + 30}" width="${FULL - 80}" height="1" fill="${t.border}" class="${c.once(0.3 + gi * 0.2, { from: 'transform:scaleX(0)', dur: 1.2, origin: 'left center' })}"/>`;
    }
    // Spread the row's items over the space they have, with at most a 40px gap.
    const widths = g.items.map((it) => 36 + measure(it.name, { size: 17, weight: 500 }));
    const gap = Math.min(40, (FULL - 40 - 290 - widths.reduce((a, b) => a + b, 0)) / Math.max(1, g.items.length - 1));
    let x = 290;
    g.items.forEach((it, ii) => {
      const tIn = 0.45 + gi * 0.2 + ii * 0.07;
      const wave = c.anim([
        [0, 'transform:none'],
        [4 + k * 0.1, 'transform:none'],
        [4.25 + k * 0.1, 'transform:scale(1.22)'],
        [4.6 + k * 0.1, 'transform:none'],
        [c.D, 'transform:none'],
      ]);
      s +=
        `<g class="${c.once(tIn, { from: 'opacity:0;transform:translateX(-12px)' })}">` +
        `<g class="${wave}">${icon(it.icon, { x, y: y - 20, size: 26, color: t.accent })}</g>` +
        c.text(x + 36, y, it.name, { size: 17, weight: 500 }) +
        '</g>';
      x += widths[ii] + gap;
      k++;
    });
  });
  const alt = `Tools I use. ${groups.map((g) => `${g.label}: ${g.items.map((i) => i.name).join(', ')}`).join('. ')}.`;
  return { svg: await c.svg(s, alt), alt };
}

// 4. GitHub numbers: four figures that roll in like an odometer, each with a bar on a log scale.
export async function numbers({ cfg, data, theme: t }) {
  const c = new Card({ w: HALF, h: 370, theme: t, cycle: 14 });
  let s = frame(c, cfg.sections.numbers, { sample: data.sample });
  const T = data.totals;
  const STAT = {
    commits: ['commits', T.commits],
    prs: ['pull requests', T.prs],
    issues: ['issues', T.issues],
    stars: ['stars', T.stars],
    repos: ['public repos', T.repos],
    followers: ['followers', T.followers],
    contributions: ['contributions this year', data.calendar.reduce((sum, d) => sum + d.count, 0)],
  };
  const items = (cfg.stats ?? ['commits', 'prs', 'contributions', 'repos']).filter((key) => STAT[key]).slice(0, 4).map((key) => STAT[key]);
  const maxLog = Math.log10(Math.max(...items.map(([, v]) => v), 1) + 1);
  items.forEach(([label, v], i) => {
    const x = 40 + (i % 2) * 295;
    const y = 146 + Math.floor(i / 2) * 146;
    const tIn = 0.4 + i * 0.18;
    s += odometer(c, x, y, v, { size: 52, fill: t.text, tIn });
    s += c.text(x, y + 30, label, { size: 15, fill: t.text2, cls: c.once(tIn) });
    const w = 230 * (v > 0 ? Math.max(0.04, Math.log10(v + 1) / maxLog) : 0);
    s += `<rect x="${x}" y="${y + 44}" width="230" height="3" rx="1.5" fill="${t.scale[0]}"/>`;
    s += `<rect x="${x}" y="${y + 44}" width="${num(w)}" height="3" rx="1.5" fill="${t.accent}" class="${c.pop(tIn + 0.3, c.D - 0.6, 'transform:scaleX(0)', 1.6)}" style="transform-origin:left center"/>`;
  });
  const alt = `On GitHub${data.sample ? ' (sample data)' : ''}: ${items.map(([l, v]) => `${fmt(v)} ${l}`).join(', ')}.`;
  return { svg: await c.svg(s, alt), alt };
}

// 5. Languages: a donut that draws itself segment by segment.
export async function languages({ cfg, data, theme: t }) {
  const shares = languageShares(data.languages, cfg.languages);
  const c = new Card({ w: HALF, h: 370, theme: t, cycle: 14 });
  let s = frame(c, cfg.sections.languages, { sample: data.sample });
  const [cx, cy, R, SW] = [160, 214, 92, 24];
  s += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${t.scale[0]}" stroke-width="${SW}"/>`;
  let acc = 0;
  const color = (e, i) => (e.name === 'Other' ? t.lang[5] : t.lang[Math.min(i, 4)]);
  shares.forEach((e, i) => {
    const gap = shares.length > 1 ? 0.7 : 0;
    const len = Math.max(0.2, e.squares - gap);
    const tIn = 0.5 + (acc / 100) * 1.6;
    const dur = Math.max(0.12, (e.squares / 100) * 1.6);
    const draw = c.anim(
      [
        [0, `stroke-dashoffset:${len}`],
        [tIn, `stroke-dashoffset:${len}`],
        [tIn + dur, 'stroke-dashoffset:0'],
        [c.D - 0.8, 'stroke-dashoffset:0'],
        [c.D - 0.2, `stroke-dashoffset:${len}`],
        [c.D, `stroke-dashoffset:${len}`],
      ],
      { ease: 'linear' },
    );
    // The rotation sits on a wrapper: the animated class sets a CSS transform-origin that would skew it.
    s += `<g transform="rotate(${num(-90 + acc * 3.6)} ${cx} ${cy})"><circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${color(e, i)}" stroke-width="${SW}" pathLength="100" stroke-dasharray="${num(len)} 100" class="${draw}"/></g>`;
    acc += e.squares;
  });
  const top = shares[0];
  if (top) {
    s += c.text(cx, cy + 10, `${top.squares}%`, { size: 44, weight: 300, anchor: 'middle', cls: c.once(0.6, { from: 'opacity:0' }) });
    s += c.text(cx, cy + 36, top.name, { size: 14, fill: t.text2, anchor: 'middle', cls: c.once(0.7, { from: 'opacity:0' }) });
  }
  shares.forEach((e, i) => {
    const y = 124 + i * 38;
    s +=
      `<g class="${c.once(0.6 + i * 0.12, { from: 'opacity:0;transform:translateX(10px)' })}">` +
      `<circle cx="310" cy="${y - 5}" r="6" fill="${color(e, i)}"/>` +
      c.text(326, y, e.name, { size: 16, weight: 500 }) +
      c.text(HALF - 40, y, `${e.squares}%`, { font: 'mono', size: 14, fill: t.text2, anchor: 'end' }) +
      '</g>';
    if (i < shares.length - 1) s += `<rect x="300" y="${y + 13}" width="${HALF - 340}" height="1" fill="${t.border}"/>`;
  });
  s += c.text(300, 344, 'Share of code in public repos, by size', { size: 13, fill: t.text2 });
  const alt = `Languages${data.sample ? ' (sample data)' : ''}: ${shares.map((e) => `${e.name} ${e.squares}%`).join(', ')}.`;
  return { svg: await c.svg(s, alt), alt };
}

// 6. Contributions: the year as a field of dots, with the longest streak traced underneath.
export async function activity({ cfg, data, theme: t }) {
  const st = streaks(data.calendar);
  const c = new Card({ w: FULL, h: 440, theme: t, cycle: 14 });
  let s = frame(c, cfg.sections.activity, { sample: data.sample, right: 'Last 12 months' });
  const p = 22;
  const wd0 = new Date(`${st.days[0]?.date ?? '2026-01-04'}T00:00:00Z`).getUTCDay();
  const cols = Math.ceil((st.days.length + wd0) / 7);
  const x0 = (FULL - (cols - 1) * p) / 2;
  const y0 = 116;
  const at = (i) => [x0 + Math.floor((i + wd0) / 7) * p, y0 + ((i + wd0) % 7) * p];
  const R = [1.8, 3.8, 5.3, 6.8, 8.4];

  let lastLabel = -9;
  st.days.forEach((d, i) => {
    const col = Math.floor((i + wd0) / 7);
    if (d.date.endsWith('-01') && col - lastLabel >= 3) {
      s += c.text(x0 + col * p - 4, y0 - 22, monthName(d.date), { size: 12, fill: t.text2 });
      lastLabel = col;
    }
  });
  const byCol = new Map();
  st.days.forEach((d, i) => {
    const [x, y] = at(i);
    const lvl = d.level ?? levelFor(d.count);
    const col = Math.floor((i + wd0) / 7);
    byCol.set(col, (byCol.get(col) ?? '') + `<circle cx="${x}" cy="${y}" r="${R[lvl]}" fill="${t.scale[lvl]}"/>`);
  });
  for (const [col, dots] of byCol) s += `<g class="${c.once(0.2 + col * 0.02, { from: 'opacity:0;transform:scale(.6)', dur: 0.5 })}">${dots}</g>`;

  // The longest streak: rings light up day by day, then a bracket draws under it.
  const L = st.longest;
  if (L.len) {
    const step = Math.min(0.1, 3 / L.len);
    for (let k = 0; k < L.len; k++) {
      const [x, y] = at(L.startIdx + k);
      s += `<circle cx="${x}" cy="${y}" r="10.5" fill="none" stroke="${t.ink}" stroke-width="1.5" class="${c.pop(1.8 + k * step, c.D - 1, 'opacity:0;transform:scale(.4)')}"/>`;
    }
    const [xs] = at(L.startIdx);
    const [xe] = at(L.endIdx);
    const by = y0 + 6 * p + 20;
    s += `<path d="M${xs - 9} ${by - 7}V${by}H${xe + 9}V${by - 7}" fill="none" stroke="${t.accent}" stroke-width="1.5" pathLength="1" stroke-dasharray="1 2" class="${c.draw(1.8 + L.len * step, c.D - 1, 0.7)}"/>`;
    const label = `Longest streak: ${plural(L.len, 'day')}`;
    const lw = measure(label, { size: 13, weight: 600 });
    const lx = Math.min(FULL - 40 - lw / 2, Math.max(40 + lw / 2, (xs + xe) / 2));
    s += c.text(lx, by + 22, label, { size: 13, weight: 600, fill: t.accent, anchor: 'middle', cls: c.pop(2.4 + L.len * step, c.D - 1, 'opacity:0') });
  }

  s += `<rect x="40" y="320" width="${FULL - 80}" height="1" fill="${t.border}"/>`;
  const first = st.days[0]?.date;
  const lastDay = st.days.at(-1)?.date;
  const blocks = [
    [fmt(st.total), 'contributions', first ? formatRange(first, lastDay) : ''],
    [plural(st.current.len, 'day'), 'current streak', st.current.len ? formatRange(st.current.from, st.current.to) : 'starts with the next commit'],
    [plural(L.len, 'day'), 'longest streak', L.len ? formatRange(L.from, L.to) : 'none yet'],
  ];
  blocks.forEach(([big, label, sub], i) => {
    const x = 40 + i * 420;
    s += `<g class="${c.once(0.8 + i * 0.15)}">`;
    s += c.text(x, 374, big, { size: 42, weight: 300, fill: i === 2 ? t.accent : t.text });
    s += c.text(x, 400, label, { size: 15, weight: 600 });
    s += c.text(x, 421, sub, { size: 13, fill: t.text2 });
    s += '</g>';
  });

  const alt =
    `Contributions${data.sample ? ' (sample data)' : ''}: ${fmt(st.total)} in the last 12 months. ` +
    `Current streak ${plural(st.current.len, 'day')}. Longest streak ${plural(L.len, 'day')}${L.len ? `, ${formatRange(L.from, L.to)}` : ''}.`;
  return { svg: await c.svg(s, alt), alt };
}

// 7a. The heading over the project cards.
export async function workHeading({ cfg, theme: t }) {
  const sub = wrap(cfg.work.subtitle, FULL - 80, { size: 18 });
  const c = new Card({ w: FULL, h: Math.max(200, 166 + (sub.length - 1) * 26 + 34), theme: t, cycle: 14 });
  let s = frame(c, cfg.sections.work);
  const style = { size: 46, weight: 600, ls: -0.8 };
  const size = fit(cfg.work.title, style, FULL - 80);
  s += `<clipPath id="wt"><rect x="30" y="${126 - size}" width="${FULL - 60}" height="${size * 1.3}"/></clipPath>`;
  s += `<g clip-path="url(#wt)">${c.text(38, 126, cfg.work.title, { ...style, size, cls: c.once(0.3, { from: `transform:translateY(${size}px)`, dur: 1.1 }) })}</g>`;
  sub.forEach((line, i) => (s += c.text(40, 166 + i * 26, line, { size: 18, fill: t.text2, cls: c.once(0.8 + i * 0.1) })));
  const alt = `${cfg.work.title}. ${cfg.work.subtitle}`;
  return { svg: await c.svg(s, alt), alt };
}

// 7b. One project: name, what it does, and the number that proves it (the old value gets crossed out).
export async function project({ p, theme: t }) {
  const c = new Card({ w: HALF, h: 392, theme: t, cycle: 12 });
  let s = frame(c, p.kicker, { right: p.command ?? p.repo });
  const out = c.D - 1.4;

  s += `<clipPath id="pn"><rect x="30" y="70" width="${HALF - 60}" height="72"/></clipPath>`;
  s += `<g clip-path="url(#pn)">${c.text(38, 124, p.name, { size: 46, weight: 600, ls: -0.8, cls: c.once(0.3, { from: 'transform:translateY(56px)', dur: 1 }) })}</g>`;

  // A small halftone corner, fading out from the top right.
  const r = seeded(p.repo);
  let dots = '';
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 8; x++) {
      const k = Math.max(0, 1 - Math.hypot(7 - x, y) / 7.5) * (0.75 + r() * 0.25);
      if (k > 0.08) dots += `<circle cx="${HALF - 54 - (7 - x) * 14}" cy="${84 + y * 14}" r="${num(1 + 4 * k)}"/>`;
    }
  }
  s += `<g fill="${t.accent}" opacity=".55" class="${c.once(0.6, { from: 'opacity:0' })}">${dots}</g>`;

  wrap(p.description, HALF - 80, { size: 16.5 })
    .slice(0, 3)
    .forEach((line, i) => (s += c.text(40, 168 + i * 26, line, { size: 16.5, cls: c.once(0.6 + i * 0.1) })));

  const m = p.metric;
  const my = 292;
  if (m) {
    let x = 40;
    if (m.from) {
      const fs = { font: 'mono', size: 22, weight: 500 };
      const w = measure(m.from, fs);
      s += c.text(x, my, m.from, { ...fs, fill: t.text2, cls: c.once(1) });
      s += `<path d="M${x - 3} ${my - 7}H${num(x + w + 3)}" stroke="${t.text2}" stroke-width="2" pathLength="1" stroke-dasharray="1 2" class="${c.draw(1.3, out, 0.4)}"/>`;
      x += w + 18;
      s += `<path d="M${num(x)} ${my - 8}H${num(x + 36)}M${num(x + 28)} ${my - 15}l8 7-8 7" fill="none" stroke="${t.accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1 2" class="${c.draw(1.7, out, 0.45)}"/>`;
      x += 54;
    }
    s += c.text(x, my + 6, m.to, { size: 58, weight: 300, fill: t.accent, cls: c.pop(m.from ? 2.1 : 1.2, out, 'opacity:0;transform:translateY(18px)', 0.6) });
    s += c.text(40, my + 32, m.label, { size: fit(m.label, { size: 14 }, HALF - 80, 11), fill: t.text2, cls: c.once(1.1) });
  }

  // Footer: language, tags, and a pointer to the repo.
  s += `<rect x="40" y="346" width="${HALF - 80}" height="1" fill="${t.border}"/>`;
  let foot = `<circle cx="45" cy="367" r="5" fill="${GH_LANG[p.language] ?? t.accent}"/>` + c.text(58, 372, p.language, { size: 13, fill: t.text2 });
  let fx = 58 + measure(p.language, { size: 13 }) + 14;
  const cta = 'View on GitHub';
  const ctaW = measure(cta, { size: 13, weight: 600 }) + 22;
  for (const tag of p.tags ?? []) {
    const w = measure(tag, { size: 12 }) + 18;
    if (fx + w > HALF - 40 - ctaW - 10) break;
    foot += `<rect x="${num(fx)}" y="356" width="${num(w)}" height="22" rx="11" fill="none" stroke="${t.border}" stroke-width="1.2"/>`;
    foot += c.text(fx + 9, 371, tag, { size: 12, fill: t.text2 });
    fx += w + 6;
  }
  foot += c.text(HALF - 62, 372, cta, { size: 13, weight: 600, fill: t.accent, anchor: 'end' });
  foot += `<path d="M${HALF - 54} 373l10-10M${HALF - 51} 363h7v7" fill="none" stroke="${t.accent}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  s += `<g class="${c.once(1.3, { from: 'opacity:0' })}">${foot}</g>`;

  const metric = m ? ` ${m.from ? `${m.from} to ${m.to}` : m.to} ${m.label}.` : '';
  const alt = `${p.name} (${p.kicker}): ${p.description}${metric}`;
  return { svg: await c.svg(s, alt), alt };
}

// 8. A link button.
export async function link({ l, theme: t, index, w = 300 }) {
  const c = new Card({ w, h: 84, theme: t, cycle: 12 });
  let s = `<rect x="1" y="1" width="${w - 2}" height="82" rx="41" fill="${t.bg}" stroke="${t.border}" stroke-width="1.5"/>`;
  s += `<g class="${c.once(0.2 + index * 0.1, { from: 'opacity:0' })}">${icon(l.icon, { x: 32, y: 29, size: 26, color: t.accent })}`;
  s += c.text(72, 49, l.label, { size: 19, weight: 600 });
  s += '</g>';
  const nudge = c.anim([
    [0, 'transform:none'],
    [3 + index * 0.35, 'transform:none'],
    [3.3 + index * 0.35, 'transform:translate(3px,-3px)'],
    [3.7 + index * 0.35, 'transform:none'],
    [c.D, 'transform:none'],
  ]);
  s += `<path d="M${w - 49} 50l12-12M${w - 46} 38h9v9" fill="none" stroke="${t.accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${nudge}"/>`;
  return { svg: await c.svg(s, l.label), alt: l.label };
}

// 9. Footer: a sign-off, and when the numbers were last synced.
export async function footer({ cfg, data, theme: t }) {
  const c = new Card({ w: FULL, h: 180, theme: t, cycle: 14 });
  let s = frame(c);
  const f = cfg.footer;
  s += c.text(40, 84, f.signoff, { size: 32, weight: 600, ls: -0.5, cls: c.once(0.2) });
  s += c.text(40, 120, f.line, { size: 17, fill: t.text2, cls: c.once(0.4) });
  const synced = data.sample ? 'Sample data for now' : `Numbers updated ${formatRange(data.fetchedAt, data.fetchedAt)}`;
  s += c.text(FULL - 40, 84, f.signature, { size: 20, weight: 600, fill: t.accent, anchor: 'end', cls: c.once(0.6) });
  s += c.text(FULL - 40, 120, synced, { size: 13, fill: t.text2, anchor: 'end', cls: c.once(0.8, { from: 'opacity:0' }) });
  s += `<rect x="40" y="146" width="${FULL - 80}" height="1" fill="${t.border}"/>`;
  s += `<path d="M40 146.5H${FULL - 40}" stroke="${t.accent}" stroke-width="1.5" pathLength="1" stroke-dasharray="1 2" class="${c.draw(1, c.D - 1.2, 2.2)}"/>`;
  const alt = `${f.signoff} ${f.line}`;
  return { svg: await c.svg(s, alt), alt };
}
