import { DARK, LIGHT, type Theme } from '../../render/theme';

/**
 * Board themes: token sets for the canvas and the page chrome. Only the backdrop changes —
 * the five shoo colours and their shades are shared by every theme so colour-reading stays intact.
 */
interface Palette {
  bg: string;
  well: string;
  grid: string;
  ink: string;
  inkSoft: string;
  surface: string;
  dark: boolean;
}

const CREAM_LIGHT: Palette = { bg: '#FFF6E9', well: '#F3E4CF', grid: '#E7D3B8', ink: '#1E1B3A', inkSoft: '#6B6585', surface: '#FFFFFF', dark: false };
const CREAM_DARK: Palette = { bg: '#15132B', well: '#211E3F', grid: '#2D2954', ink: '#FFF6E9', inkSoft: '#A59FC4', surface: '#221F40', dark: true };

/** light / dark variants; a theme with a single palette ignores the system setting. */
const PALETTES: Record<string, { light: Palette; dark: Palette }> = {
  cream: { light: CREAM_LIGHT, dark: CREAM_DARK },
  mint: {
    light: { bg: '#EEF8F0', well: '#D7EEDC', grid: '#BCDFC6', ink: '#1E1B3A', inkSoft: '#557566', surface: '#FFFFFF', dark: false },
    dark: { bg: '#0F221D', well: '#173328', grid: '#244A3B', ink: '#EEF8F0', inkSoft: '#8FB8A4', surface: '#1A3A30', dark: true },
  },
  sunset: {
    light: { bg: '#FFF0E6', well: '#FFDCCB', grid: '#F6C2A8', ink: '#1E1B3A', inkSoft: '#86606C', surface: '#FFFFFF', dark: false },
    dark: { bg: '#24142A', well: '#361D3A', grid: '#4C2A4E', ink: '#FFF0E6', inkSoft: '#C49AB0', surface: '#3A2140', dark: true },
  },
  night: (() => {
    const p: Palette = { bg: '#0E0C24', well: '#1A1840', grid: '#2B2866', ink: '#FFF6E9', inkSoft: '#9C97C9', surface: '#1D1A45', dark: true };
    return { light: p, dark: p };
  })(),
  seaside: {
    light: { bg: '#EDF5FC', well: '#D5E6F5', grid: '#B7D2EC', ink: '#1E1B3A', inkSoft: '#56708C', surface: '#FFFFFF', dark: false },
    dark: { bg: '#0E1A2B', well: '#16273F', grid: '#213856', ink: '#EDF5FC', inkSoft: '#8DA6C4', surface: '#182C46', dark: true },
  },
};

const systemDark = (): boolean => matchMedia('(prefers-color-scheme: dark)').matches;

function palette(id: string, dark: boolean): Palette {
  const set = PALETTES[id] ?? PALETTES.cream;
  return dark ? set.dark : set.light;
}

/** Canvas theme for a board-theme id (pieces/shades are always the brand five). */
export function boardTheme(id: string, dark = systemDark()): Theme {
  if (id === 'cream' || !PALETTES[id]) return dark ? DARK : LIGHT;
  const p = palette(id, dark);
  const base = p.dark ? DARK : LIGHT;
  return { ...base, bg: p.bg, well: p.well, grid: p.grid, ink: p.ink, hint: p.ink, eye: p.dark ? p.bg : base.eye };
}

const VARS: [string, keyof Palette][] = [
  ['--bg', 'bg'],
  ['--well', 'well'],
  ['--ink', 'ink'],
  ['--ink-soft', 'inkSoft'],
  ['--surface', 'surface'],
];

/** Re-skins the page chrome (CSS variables + browser theme colour) to match the board theme. */
export function applyChrome(id: string, dark = systemDark()): void {
  const root = document.documentElement.style;
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  if (id === 'cream' || !PALETTES[id]) {
    // Default: let styles.css and its prefers-color-scheme rules take over again.
    for (const [v] of VARS) root.removeProperty(v);
    root.removeProperty('color-scheme');
    metas.forEach((m) => m.dataset.orig && m.setAttribute('content', m.dataset.orig));
    return;
  }
  const p = palette(id, dark);
  for (const [v, k] of VARS) root.setProperty(v, String(p[k]));
  root.setProperty('color-scheme', p.dark ? 'dark' : 'light');
  metas.forEach((m) => {
    m.dataset.orig ??= m.getAttribute('content') ?? '';
    m.setAttribute('content', p.bg);
  });
}
