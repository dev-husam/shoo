import { audioContext, existingAudioContext } from './sfx';

/**
 * Calm generative background music — no audio files.
 *
 * A slow random walk over a major pentatonic scale, soft sine/triangle voices with
 * long envelopes, a low drone every two bars, all through a gentle low-pass.
 * Notes are scheduled ahead on the AudioContext clock by one coarse timer
 * (Chris Wilson's "tale of two clocks" pattern), not one timer per note, so it
 * stays sample-accurate and costs almost no CPU.
 */

const BEAT = 60 / 54; // seconds per beat (~54 bpm)
const LOOKAHEAD = 1.6; // seconds scheduled ahead
const TICK_MS = 400; // scheduler wake-up period
// C major pentatonic across two octaves (C4..A5), plus low roots for the drone.
const SCALE = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];
const ROOTS = [130.81, 98.0, 110.0, 87.31]; // C3 G2 A2 F2

/** Deterministic, seedable note pattern — kept pure for tests. */
export class Melody {
  private idx = 4;
  private beat = 0;
  constructor(private rand: () => number = Math.random) {}

  /** Next beat: a melody note (Hz) or null for a rest, plus a drone root on bar starts. */
  next(): { note: number | null; root: number | null; accent: boolean } {
    const b = this.beat++;
    const bar = Math.floor(b / 4);
    const root = b % 8 === 0 ? ROOTS[(bar / 2) % ROOTS.length] : null;
    // Rests make it breathe: ~35% of beats are silent.
    if (this.rand() < 0.35) return { note: null, root, accent: false };
    const step = Math.floor(this.rand() * 5) - 2; // -2..+2 scale steps
    this.idx = Math.max(0, Math.min(SCALE.length - 1, this.idx + step));
    return { note: SCALE[this.idx], root, accent: b % 4 === 0 };
  }
}

let bus: GainNode | null = null;
let filter: BiquadFilterNode | null = null;
let timer = 0;
let nextTime = 0;
let melody = new Melody();
let volume = 0.5;
let wanted = false;
const PEAK = 0.22; // music sits well under the SFX

function ensureBus(a: AudioContext): GainNode {
  if (!bus) {
    filter = a.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;
    bus = a.createGain();
    bus.gain.value = 0.0001;
    bus.connect(filter).connect(a.destination);
  }
  return bus;
}

function voice(a: AudioContext, out: AudioNode, freq: number, t: number, dur: number, gain: number, type: OscillatorType): void {
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.25, dur * 0.3));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function schedule(): void {
  const a = existingAudioContext();
  if (!a || !bus) return;
  const horizon = a.currentTime + LOOKAHEAD;
  while (nextTime < horizon) {
    const { note, root, accent } = melody.next();
    if (note) voice(a, bus, note, nextTime, BEAT * 2.4, accent ? 0.5 : 0.34, accent ? 'triangle' : 'sine');
    if (root) voice(a, bus, root, nextTime, BEAT * 7.5, 0.4, 'sine');
    nextTime += BEAT;
  }
  timer = window.setTimeout(schedule, TICK_MS);
}

function level(): number {
  return Math.max(0.0001, volume * PEAK);
}

/** Start (or resume) the loop. Call from a user gesture the first time. */
export function startMusic(): void {
  wanted = true;
  if (timer || volume <= 0) return;
  const a = audioContext();
  if (!a) return;
  const b = ensureBus(a);
  // Never "catch up" a backlog after a pause: start fresh from now.
  nextTime = a.currentTime + 0.1;
  melody = new Melody();
  b.gain.cancelScheduledValues(a.currentTime);
  b.gain.setValueAtTime(Math.max(0.0001, b.gain.value), a.currentTime);
  b.gain.exponentialRampToValueAtTime(level(), a.currentTime + 2.5);
  schedule();
}

/** Stop scheduling; already-queued notes ring out under a quick fade. */
export function stopMusic(fade = 0.6): void {
  wanted = false;
  pauseMusic(fade);
}

/** Stop the scheduler without changing whether music is wanted (backgrounding). */
export function pauseMusic(fade = 0.3): void {
  clearTimeout(timer);
  timer = 0;
  const a = existingAudioContext();
  if (a && bus) {
    bus.gain.cancelScheduledValues(a.currentTime);
    bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), a.currentTime);
    bus.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + fade);
  }
}

export function resumeMusic(): void {
  if (wanted) startMusic();
}

export function musicPlaying(): boolean {
  return timer !== 0;
}

export function setMusicVolume(v: number): void {
  volume = v;
  if (v <= 0) {
    if (timer) pauseMusic(0.2);
    return;
  }
  if (wanted && !timer) {
    startMusic();
    return;
  }
  const a = existingAudioContext();
  if (a && bus && timer) {
    bus.gain.cancelScheduledValues(a.currentTime);
    bus.gain.setTargetAtTime(level(), a.currentTime, 0.1);
  }
}

/** Dip under the win jingle, then swell back. */
export function duckMusic(seconds = 2.2): void {
  const a = existingAudioContext();
  if (!a || !bus || !timer) return;
  const t = a.currentTime;
  bus.gain.cancelScheduledValues(t);
  bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), t);
  bus.gain.exponentialRampToValueAtTime(level() * 0.15, t + 0.12);
  bus.gain.setValueAtTime(level() * 0.15, t + seconds);
  bus.gain.exponentialRampToValueAtTime(level(), t + seconds + 1.8);
}
