// Logos from simple-icons, with simple line icons for anything it doesn't carry.
import * as simpleIcons from 'simple-icons';

const bySlug = new Map(Object.values(simpleIcons).filter((i) => i?.slug && i.path).map((i) => [i.slug, i]));

// 24x24 line icons, drawn with a stroke.
const LINE = {
  aws:
    '<path d="M7 16.5a4 4 0 0 1-.55-7.96A5.5 5.5 0 0 1 17.2 8.1a4.2 4.2 0 0 1 .3 8.4z"/><path d="M5.5 20c3.9 1.7 9.1 1.7 13 0"/><path d="M16.8 18.6l1.7 1.4-1.9.9"/>',
  linkedin:
    '<rect x="3" y="3" width="18" height="18" rx="3.5"/><path d="M8 10.5V17M8 7.4v.01M12 17v-6.5M12 13.6a2.8 2.8 0 0 1 5.6 0V17"/>',
  email: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.8 7.2 12 13l8.2-5.8"/>',
  writing: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  square: '<rect x="5" y="5" width="14" height="14" rx="3"/>',
};

export function icon(slug, { x, y, size, color }) {
  const s = size / 24;
  const si = bySlug.get(slug);
  if (si) return `<path transform="translate(${x} ${y}) scale(${s})" d="${si.path}" fill="${color}"/>`;
  return (
    `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="${color}" stroke-width="1.8" ` +
    `stroke-linecap="round" stroke-linejoin="round">${LINE[slug] ?? LINE.square}</g>`
  );
}
