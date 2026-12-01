import type { Board } from '../../core/types';
import { fmtNum, t, tn } from '../../i18n';
import { Renderer } from '../../render/renderer';
import { $, onTap, showScreen } from '../../ui/dom';
import { boardTheme } from '../cosmetics/boardThemes';
import { skinPainter } from '../cosmetics/skins';
import { buy, catalog, coinsOf, equip, equipped, findItem, ownedCount, owns, type HasProgression, type ItemKind } from './economy';
import { itemName } from './ui';

/** 3×3 showcase with all five colours and all four directions. */
const PREVIEW: Board = {
  size: 3,
  pieces: [
    { id: 0, dir: 1, r: 0, c: 2, len: 3, color: 0 },
    { id: 1, dir: 0, r: 1, c: 0, len: 2, color: 2 },
    { id: 2, dir: 2, r: 1, c: 1, len: 1, color: 1 },
    { id: 3, dir: 2, r: 2, c: 2, len: 2, color: 4 },
    { id: 4, dir: 3, r: 2, c: 1, len: 1, color: 3 },
  ],
};

/** Tiny tile board: two shoos facing opposite ways. */
const THUMB: Board = {
  size: 2,
  pieces: [
    { id: 0, dir: 1, r: 0, c: 1, len: 2, color: 0 },
    { id: 1, dir: 3, r: 1, c: 0, len: 2, color: 3 },
  ],
};

type Tile = { kind: ItemKind; id: string; el: HTMLButtonElement; r: Renderer };

/** The #collection screen: browse, unlock with coins, equip, live preview. */
export class Collection {
  private tab: ItemKind = 'skin';
  private sel: Record<ItemKind, string> = { skin: '', theme: '' };
  private preview: Renderer | null = null;
  private tiles: Tile[] = [];

  constructor(
    private save: HasProgression,
    /** Called after a purchase or equip, so the game can persist and re-apply cosmetics. */
    private onChange: () => void,
    private click: () => void,
    onBack: () => void,
  ) {
    onTap($('btn-col-back'), onBack);
    onTap($('btn-col-action'), () => this.act());
    for (const kind of ['skin', 'theme'] as const) onTap($(`tab-${kind}`), () => this.setTab(kind));
  }

  open(): void {
    this.click();
    this.sel = { skin: equipped(this.save, 'skin'), theme: equipped(this.save, 'theme') };
    showScreen('collection');
    if (!this.preview) this.build();
    this.setTab(this.tab, false);
  }

  /** Language changed: rename the tiles and refresh every label. */
  relabel(): void {
    if (!this.preview) return;
    for (const t of this.tiles) t.el.querySelector('.tile-name')!.textContent = itemName(t.kind, t.id);
    this.renderSelection(false);
  }

  /** Re-draw all canvases with the current equipped look (theme or system dark mode changed). */
  refresh(): void {
    if (!this.preview) return;
    for (const t of this.tiles) {
      t.r.setTheme(boardTheme(t.kind === 'theme' ? t.id : equipped(this.save, 'theme')));
      t.r.setSkin(skinPainter(t.kind === 'skin' ? t.id : equipped(this.save, 'skin')));
    }
    this.renderSelection(false);
  }

  private build(): void {
    this.preview = new Renderer($<HTMLCanvasElement>('col-canvas'), boardTheme(equipped(this.save, 'theme')));
    for (const kind of ['skin', 'theme'] as const) {
      const grid = $(`col-grid-${kind}`);
      for (const item of catalog(kind)) {
        const el = document.createElement('button');
        el.className = 'tile';
        el.innerHTML = `<span class="thumb"><canvas aria-hidden="true"></canvas></span><span class="tile-name"></span><span class="tile-tag"></span>`;
        el.querySelector('.tile-name')!.textContent = itemName(kind, item.id);
        grid.append(el);
        const r = new Renderer(el.querySelector('canvas')!, boardTheme(equipped(this.save, 'theme')));
        r.load(THUMB);
        const tile: Tile = { kind, id: item.id, el, r };
        onTap(el, () => {
          this.click();
          this.sel[kind] = item.id;
          this.renderSelection(true);
        });
        this.tiles.push(tile);
      }
    }
    this.refresh();
  }

  private setTab(kind: ItemKind, sound = true): void {
    if (sound) this.click();
    this.tab = kind;
    $('col-note').textContent = '';
    for (const k of ['skin', 'theme'] as const) {
      $(`tab-${k}`).setAttribute('aria-selected', String(k === kind));
      $(`col-grid-${k}`).hidden = k !== kind;
    }
    this.renderSelection(true);
  }

  /** Updates tiles, the preview canvas and the action button. `replay` re-runs the pop-in. */
  private renderSelection(replay: boolean): void {
    const s = this.save;
    const coins = coinsOf(s);
    $('col-coins').textContent = `🪙 ${fmtNum(coins)}`;
    $('col-coins').setAttribute('aria-label', tn('coins', coins));
    const { owned, total } = ownedCount(s);
    $('col-count').textContent = t('home.collected', { owned, total });

    for (const tile of this.tiles) {
      const item = findItem(tile.kind, tile.id)!;
      const have = owns(s, tile.kind, tile.id);
      const on = equipped(s, tile.kind) === tile.id;
      const tag = on ? t('col.tagOn') : have ? t('col.tagOwned') : `🪙 ${fmtNum(item.price)}`;
      tile.el.querySelector('.tile-tag')!.textContent = tag;
      tile.el.classList.toggle('locked', !have);
      tile.el.classList.toggle('on', on);
      tile.el.setAttribute('aria-current', String(this.sel[tile.kind] === tile.id));
      tile.el.setAttribute('aria-pressed', String(on));
      const state = on ? t('col.stateOn') : have ? t('col.stateOwned') : tn('col.stateLocked', item.price);
      const name = itemName(tile.kind, tile.id);
      tile.el.setAttribute('aria-label', t(tile.kind === 'skin' ? 'col.skinAria' : 'col.boardAria', { name, state }));
    }

    // Preview: the selected item of this tab, combined with what's equipped in the other.
    const kind = this.tab;
    const id = this.sel[kind];
    const item = findItem(kind, id)!;
    const p = this.preview!;
    p.setTheme(boardTheme(kind === 'theme' ? id : equipped(s, 'theme')));
    p.setSkin(skinPainter(kind === 'skin' ? id : equipped(s, 'skin')));
    if (replay) p.load(PREVIEW);
    const name = itemName(kind, id);
    $('col-name').textContent = name;

    const btn = $<HTMLButtonElement>('btn-col-action');
    const have = owns(s, kind, id);
    const on = equipped(s, kind) === id;
    const short = item.price - coins;
    btn.classList.toggle('muted', on || (!have && short > 0));
    btn.setAttribute('aria-disabled', String(on || (!have && short > 0)));
    if (on) btn.textContent = t('col.inUse');
    else if (have) btn.textContent = t('col.use');
    else if (short > 0) btn.textContent = t('col.short', { n: short });
    else btn.textContent = t('col.unlock', { price: item.price });
    btn.setAttribute(
      'aria-label',
      on
        ? t('col.inUseAria', { name })
        : have
          ? t('col.useAria', { name })
          : short > 0
            ? tn('col.shortAria', short, { name })
            : tn('col.unlockAria', item.price, { name }),
    );
  }

  private act(): void {
    const kind = this.tab;
    const id = this.sel[kind];
    const note = $('col-note');
    if (!owns(this.save, kind, id)) {
      if (buy(this.save, kind, id) !== 'bought') return;
      note.textContent = t('col.unlocked', { name: itemName(kind, id) });
    } else if (equipped(this.save, kind) === id) {
      return;
    } else {
      note.textContent = '';
    }
    this.click();
    equip(this.save, kind, id);
    this.onChange();
    this.refresh();
  }
}
