/** Tiny typed DOM helpers — no framework needed for four screens. */
export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
};

export type ScreenId = 'home' | 'play' | 'collection' | 'archive' | 'stats' | 'settings';

/** Home is the root; every other screen is one level deep. Drives the slide direction in CSS. */
export function showScreen(id: ScreenId): void {
  document.documentElement.dataset.nav = id === 'home' ? 'back' : 'fwd';
  for (const el of document.querySelectorAll<HTMLElement>('.screen')) {
    el.classList.toggle('active', el.id === id);
  }
}

export function onTap(el: HTMLElement, fn: () => void): void {
  el.addEventListener('click', fn);
}
