/** Brand tokens — mirror of brand/palette.json. Keep in sync. */
export interface Theme {
  bg: string;
  well: string;
  grid: string;
  ink: string;
  eye: string;
  danger: string;
  hint: string;
  /** Soft contact shadow under pieces (night-tinted; never ink, which is cream in dark mode). */
  shadow: string;
  pieces: readonly string[];
  shade: readonly string[];
}

const PIECES = ['#FF6B57', '#FFB627', '#2EC4A6', '#4D9DE0', '#9B6BFF'] as const; // coral, mango, mint, sky, grape
const SHADE = ['#D9493A', '#E0951A', '#1E9C83', '#3477B8', '#7A4BE0'] as const;

export const LIGHT: Theme = {
  bg: '#FFF6E9',
  well: '#F3E4CF',
  grid: '#E7D3B8',
  ink: '#1E1B3A',
  eye: '#1E1B3A',
  danger: '#E5383B',
  hint: '#1E1B3A',
  shadow: 'rgba(30, 27, 58, 0.14)',
  pieces: PIECES,
  shade: SHADE,
};

export const DARK: Theme = {
  bg: '#15132B',
  well: '#211E3F',
  grid: '#2D2954',
  ink: '#FFF6E9',
  eye: '#15132B',
  danger: '#FF5A5F',
  hint: '#FFF6E9',
  shadow: 'rgba(5, 4, 15, 0.38)',
  pieces: PIECES,
  shade: SHADE,
};

export function currentTheme(): Theme {
  return matchMedia('(prefers-color-scheme: dark)').matches ? DARK : LIGHT;
}
