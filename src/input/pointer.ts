/**
 * Tap input on the board. Uses pointerdown (not click) so a tap reacts on touch
 * start — no 300 ms delay, feels instant. Only the primary pointer counts.
 */
export function bindTaps(canvas: HTMLCanvasElement, onTap: (clientX: number, clientY: number) => void): () => void {
  const handler = (e: PointerEvent): void => {
    if (!e.isPrimary || e.button > 0) return;
    e.preventDefault();
    onTap(e.clientX, e.clientY);
  };
  canvas.addEventListener('pointerdown', handler, { passive: false });
  return () => canvas.removeEventListener('pointerdown', handler);
}
