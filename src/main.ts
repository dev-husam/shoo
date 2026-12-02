import './ui/styles.css';
import { Game } from './app/game';
import { detectLocale, loadLocale, resolveLocale, setLocale } from './i18n';
import { applyLocale } from './i18n/dom';
import { loadSave } from './platform/storage';

async function boot(): Promise<void> {
  // Fetch the device language's catalogue while the save loads, then apply the
  // final choice (the save may hold a Settings override) once both are ready.
  const tags = navigator.languages ?? [navigator.language];
  const device = loadLocale(detectLocale(tags));
  const save = await loadSave();
  const lang = resolveLocale(save.lang, tags);
  await Promise.all([device, loadLocale(lang)]);
  setLocale(lang);
  applyLocale();
  const game = new Game(save);
  // Dev-only handle for automated play-testing; tree-shaken from production builds.
  if (import.meta.env.DEV) (window as unknown as { __shoo: Game }).__shoo = game;
}

void boot();
