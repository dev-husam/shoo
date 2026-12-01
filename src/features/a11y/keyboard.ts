/**
 * Keyboard play on the board canvas: arrow keys move a focus cell, Enter/Space
 * taps it. H = hint, U / Ctrl+Z = undo. The ring only shows after keyboard use.
 */
export interface KeyboardHandlers {
  size(): number;
  moved(r: number, c: number): void;
  tap(r: number, c: number): void;
  hint(): void;
  undo(): void;
  showFocus(cell: [number, number] | null): void;
}

const MOVES: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

export class BoardKeyboard {
  private r = 0;
  private c = 0;
  private active = false;

  constructor(
    canvas: HTMLCanvasElement,
    private h: KeyboardHandlers,
  ) {
    canvas.addEventListener('keydown', (e) => this.onKey(e));
    canvas.addEventListener('pointerdown', () => this.hide());
    canvas.addEventListener('blur', () => this.hide());
    canvas.addEventListener('focus', () => {
      if (canvas.matches(':focus-visible')) this.show();
    });
  }

  /** New board: park focus in the middle. */
  reset(): void {
    const n = this.h.size();
    this.r = this.c = Math.floor((n - 1) / 2);
    if (this.active) this.h.showFocus([this.r, this.c]);
  }

  private show(): void {
    this.active = true;
    this.h.showFocus([this.r, this.c]);
    this.h.moved(this.r, this.c);
  }

  private hide(): void {
    if (!this.active) return;
    this.active = false;
    this.h.showFocus(null);
  }

  private onKey(e: KeyboardEvent): void {
    const mv = MOVES[e.key];
    if (mv) {
      e.preventDefault();
      if (!this.active) return this.show();
      const n = this.h.size();
      this.r = Math.max(0, Math.min(n - 1, this.r + mv[0]));
      this.c = Math.max(0, Math.min(n - 1, this.c + mv[1]));
      this.h.showFocus([this.r, this.c]);
      this.h.moved(this.r, this.c);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!this.active) return this.show();
      this.h.tap(this.r, this.c);
    } else if (e.key === 'h' || e.key === 'H') {
      e.preventDefault();
      this.h.hint();
    } else if (e.key === 'u' || e.key === 'U' || ((e.ctrlKey || e.metaKey) && e.key === 'z')) {
      e.preventDefault();
      this.h.undo();
    }
  }
}
