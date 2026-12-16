// Draws every card twice (light and dark) into profile/cards/, checks each SVG parses, and writes README.md.
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { esc } from './lib/core.mjs';
import { buildThemes } from './lib/palette.mjs';
import { portrait as loadPortrait } from './lib/avatar.mjs';
import { sampleData } from './lib/data.mjs';
import * as cards from './lib/cards.mjs';

const DIR = import.meta.dirname;
const ROOT = join(DIR, '..');
const CARDS = join(DIR, 'cards');

const cfg = JSON.parse(await readFile(join(DIR, 'config.json'), 'utf8'));
const dataFile = join(DIR, 'data', 'github.json');
const data = existsSync(dataFile) ? JSON.parse(await readFile(dataFile, 'utf8')) : sampleData(cfg.username);
if (data.sample) console.log('render: no fetched data yet, so the numbers, languages and activity cards use sample data.');

const avatarFile = join(DIR, cfg.avatar?.file ?? 'avatar.jpg');
// One tone grid per halftone layer, coarse to fine; the header resolves through them in order.
const levels = cfg.avatar?.levels ?? [12, 24, 48, 104];
const portraits = (await Promise.all(levels.map((size) => loadPortrait(avatarFile, { size, crop: cfg.avatar?.crop })))).filter(Boolean);
if (!portraits.length) console.log(`render: no photo at ${avatarFile}, so the header has no portrait.`);

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// Link buttons share one row: each gets an equal slice of it, drawn wide enough to keep its height.
const linkPct = Math.floor(98 / cfg.links.length) - 1;
const linkW = Math.round((1280 * linkPct) / 98);
const jobs = [
  ['header', (theme) => cards.header({ cfg, data, theme, portraits })],
  ['journey', (theme) => cards.journey({ cfg, theme })],
  ['toolkit', (theme) => cards.toolkit({ cfg, theme })],
  ['numbers', (theme) => cards.numbers({ cfg, data, theme })],
  ['languages', (theme) => cards.languages({ cfg, data, theme })],
  ['activity', (theme) => cards.activity({ cfg, data, theme })],
  ['work', (theme) => cards.workHeading({ cfg, theme })],
  ...cfg.projects.map((p, index) => [`project-${slug(p.name)}`, (theme) => cards.project({ p, index, theme })]),
  ...cfg.links.map((l, index) => [`link-${slug(l.label)}`, (theme) => cards.link({ l, theme, index, w: linkW })]),
  ['footer', (theme) => cards.footer({ cfg, data, theme })],
];

// Start clean so cards for removed projects or links don't linger.
await rm(CARDS, { recursive: true, force: true });
const themes = buildThemes(cfg.theme);
const alts = {};
let bytes = 0;
for (const mode of ['light', 'dark']) {
  await mkdir(join(CARDS, mode), { recursive: true });
  for (const [name, draw] of jobs) {
    const { svg, alt } = await draw(themes[mode]);
    await sharp(Buffer.from(svg)).metadata(); // throws if the SVG doesn't parse
    await writeFile(join(CARDS, mode, `${name}.svg`), svg);
    alts[name] = alt;
    bytes += svg.length;
  }
}

// README.md: a <picture> per card, so GitHub picks the light or dark version.
const pic = (name, width) =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/dark/${name}.svg">` +
  `<img src="profile/cards/light/${name}.svg" width="${width}" alt="${esc(alts[name])}"></picture>`;
const linked = (href, name, width) => `<a href="${esc(href)}">${pic(name, width)}</a>`;
const pairs = (items) => {
  const out = [];
  for (let i = 0; i < items.length; i += 2) out.push(items.slice(i, i + 2).join('\n'));
  return out;
};

const blocks = [
  pic('header', '100%'),
  pic('journey', '100%'),
  pic('toolkit', '100%'),
  `${pic('numbers', '49%')}\n${pic('languages', '49%')}`,
  pic('activity', '100%'),
  pic('work', '100%'),
  ...pairs(cfg.projects.map((p) => linked(`https://github.com/${p.repo}`, `project-${slug(p.name)}`, '49%'))),
  cfg.links.map((l) => linked(l.url, `link-${slug(l.label)}`, `${linkPct}%`)).join('\n'),
  pic('footer', '100%'),
];
const readme = [
  '<!-- Written by profile/render.mjs from profile/config.json. Edit the config, not this file. -->',
  '<div align="center">',
  '',
  blocks.join('\n\n'),
  '',
  '</div>',
  '',
].join('\n');
await writeFile(join(ROOT, 'README.md'), readme);

console.log(`render: wrote ${jobs.length * 2} cards (${(bytes / 1024).toFixed(0)} KB) and README.md${data.sample ? ' [sample data]' : ''}.`);
