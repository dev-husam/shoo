export const easeInCubic = (t: number): number => t * t * t;
export const easeOutBack = (t: number): number => {
  const c = 1.70158;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};
/** 0 → 1 → 0 bump curve for blocked moves. */
export const bump = (t: number): number => (t < 0.45 ? easeOutQuad(t / 0.45) : 1 - easeInOutQuad((t - 0.45) / 0.55));
export const easeOutQuad = (t: number): number => 1 - (1 - t) * (1 - t);
export const easeInOutQuad = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
