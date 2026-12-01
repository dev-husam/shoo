import './ui/styles.css';
import { Game } from './app/game';
import { loadSave } from './platform/storage';

async function boot(): Promise<void> {
  const save = await loadSave();
  const game = new Game(save);
  // Dev-only handle for automated play-testing; tree-shaken from production builds.
  if (import.meta.env.DEV) (window as unknown as { __shoo: Game }).__shoo = game;
}

void boot();
