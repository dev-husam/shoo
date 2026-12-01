/**
 * Procedural sound effects via WebAudio — zero audio files, zero licensing, ~1 KB.
 * The AudioContext is created lazily on the first user gesture (autoplay policies).
 */
let ctx: AudioContext | null = null;
let enabled = true;
let sfxVol = 0.8;
/** SFX bus — music has its own bus (see music.ts), both feed the destination. */
let sfxBus: GainNode | null = null;

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}

export function setSfxVolume(v: number): void {
  sfxVol = v;
  if (sfxBus) sfxBus.gain.value = v;
}

/** Shared AudioContext for SFX and music, created lazily (autoplay policies). */
export function audioContext(): AudioContext | null {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** The context if one exists — never creates (or resumes) one. */
export function existingAudioContext(): AudioContext | null {
  return ctx;
}

function ac(): AudioContext | null {
  if (!enabled || sfxVol <= 0) return null;
  const a = audioContext();
  if (a && !sfxBus) {
    sfxBus = a.createGain();
    sfxBus.gain.value = sfxVol;
    sfxBus.connect(a.destination);
  }
  return a;
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number, delay = 0): void {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(sfxBus ?? a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** Rising pitch with combo so fast clears feel musical. */
export function sfxShoo(combo: number): void {
  const base = 520 * Math.pow(2, Math.min(combo, 12) / 12);
  tone(base, 0.16, 'triangle', 0.18, base * 1.9);
}

export function sfxBump(): void {
  tone(140, 0.18, 'square', 0.08, 90);
}

export function sfxWin(): void {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.28, 'triangle', 0.16, undefined, i * 0.09));
}

export function sfxLose(): void {
  [392, 311.13, 233.08].forEach((f, i) => tone(f, 0.3, 'sine', 0.14, undefined, i * 0.12));
}

export function sfxClick(): void {
  tone(880, 0.05, 'sine', 0.08);
}

/** Release audio hardware when backgrounded. */
export function suspendAudio(): void {
  void ctx?.suspend();
}
