import './ui/styles.css';
import { Game } from './app/game';
import { detectLocale, resolveLocale, setLocale } from './i18n';
import { applyLocale } from './i18n/dom';
import { loadSave } from './platform/storage';

async function boot(): Promise<void> {
  // Translate the static markup straight away from the device language, then
  // re-apply once the save (which may hold a Settings override) has loaded.
  setLocale(detectLocale(navigator.languages ?? [navigator.language]));
  applyLocale();
  const save = await loadSave();
  setLocale(resolveLocale(save.lang, navigator.languages ?? [navigator.language]));
  applyLocale();
  const game = new Game(save);
  // Dev-only handle for automated play-testing; tree-shaken from production builds.
  if (import.meta.env.DEV) (window as unknown as { __shoo: Game }).__shoo = game;
}

void boot();
