// Turns the light/dark colours in config.json into the theme object every card reads.
export function buildThemes(theme) {
  const out = {};
  for (const mode of ['light', 'dark']) {
    const c = theme[mode];
    const light = mode === 'light';
    out[mode] = {
      mode,
      bg: c.card,
      border: c.border,
      text: c.text,
      text2: c.textSecondary,
      accent: c.accent,
      deep: c.deep,
      soft: c.soft,
      ink: c.ink,
      scale: c.scale,
      // Halftone dots from faint to strong: in light mode strong means dark, in dark mode it means bright.
      dots: light ? [c.accent, c.deep, c.ink] : [c.deep, c.accent, c.ink],
      lang: light ? [c.accent, c.ink, c.soft, c.textSecondary, c.deep, c.scale[1]] : [c.accent, c.ink, c.deep, c.textSecondary, c.soft, c.scale[1]],
    };
  }
  return out;
}
