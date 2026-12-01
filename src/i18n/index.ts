/**
 * Tiny typed i18n: no runtime dependency, keys typed from the English catalogue.
 * Pure (no DOM) so core/ and tests can use it; src/i18n/dom.ts applies it to the page.
 *
 * The module starts in English and only changes when setLocale() is called (main.ts
 * does that from the save + navigator.languages), so tests are locale-independent.
 */
import { en } from './locales/en';
import { ar } from './locales/ar';
import { es } from './locales/es';
import { fr } from './locales/fr';
import { ptBR } from './locales/pt-BR';

export type Locale = 'en' | 'ar' | 'es' | 'fr' | 'pt-BR';
/** Saved language choice: a locale, or 'system' to follow the device. */
export type LangPref = Locale | 'system';

type En = typeof en;
export type Key = keyof En;
/** Keys whose English entry is a plain string. */
export type TextKey = { [K in Key]: En[K] extends string ? K : never }[Key];
/** Keys whose English entry is a plural object (use tn()). */
export type PluralKey = Exclude<Key, TextKey>;
/** One message per Intl.PluralRules category; `other` is always required. */
export type Plural = { other: string } & Partial<Record<Intl.LDMLPluralRule, string>>;
/** Shape every translation must match: same keys, strings stay strings, plurals stay plurals. */
export type Catalog = { [K in Key]: En[K] extends string ? string : Plural };
export type Vars = Record<string, string | number>;

export const LOCALES: readonly Locale[] = ['en', 'ar', 'es', 'fr', 'pt-BR'];
/** Endonyms for the language picker (always shown in their own language). */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: 'English',
  ar: 'العربية',
  es: 'Español',
  fr: 'Français',
  'pt-BR': 'Português (Brasil)',
};

export const CATALOGS: Record<Locale, Catalog> = { en, ar, es, fr, 'pt-BR': ptBR };

/**
 * BCP 47 tag handed to Intl. Arabic is pinned to Western digits (-u-nu-latn) so every
 * number in the UI, the timer and the share card uses one digit system whatever the
 * device's ICU default is. Swap to 'ar-u-nu-arab' for Eastern Arabic digits.
 */
const INTL_TAG: Record<Locale, string> = { en: 'en', ar: 'ar-u-nu-latn', es: 'es', fr: 'fr', 'pt-BR': 'pt-BR' };

let current: Locale = 'en';
let cat: Catalog = en;
let nf: Intl.NumberFormat;
let pr: Intl.PluralRules;
const dtf = new Map<string, Intl.DateTimeFormat>();

function rebuild(): void {
  nf = new Intl.NumberFormat(INTL_TAG[current]);
  pr = new Intl.PluralRules(INTL_TAG[current]);
  dtf.clear();
}
rebuild();

export function getLocale(): Locale {
  return current;
}

export function setLocale(l: Locale): void {
  current = l;
  cat = CATALOGS[l];
  rebuild();
}

export function isLocale(v: unknown): v is Locale {
  return typeof v === 'string' && (LOCALES as readonly string[]).includes(v);
}

export function isRtl(l: Locale = current): boolean {
  return l === 'ar';
}

/** Attributes for <html>. */
export function htmlAttrs(l: Locale = current): { lang: string; dir: 'ltr' | 'rtl' } {
  return { lang: l, dir: isRtl(l) ? 'rtl' : 'ltr' };
}

/** Best supported locale for a list of BCP 47 tags (e.g. navigator.languages). */
export function detectLocale(tags: readonly string[]): Locale {
  for (const raw of tags) {
    const tag = raw.toLowerCase();
    const base = tag.split(/[-_]/)[0];
    if (base === 'pt') return 'pt-BR'; // pt-PT players get Brazilian Portuguese rather than English
    if (isLocale(base)) return base;
  }
  return 'en';
}

/** The locale to use for a saved preference ('system' / missing / junk → device languages). */
export function resolveLocale(pref: unknown, tags: readonly string[]): Locale {
  return isLocale(pref) ? pref : detectLocale(tags);
}

function fill(msg: string, vars?: Vars): string {
  if (!vars) return msg;
  return msg.replace(/\{(\w+)\}/g, (m, name: string) => {
    const v = vars[name];
    if (v === undefined) return m;
    return typeof v === 'number' ? nf.format(v) : v;
  });
}

/** Translate a plain message. Number vars are formatted for the current locale. */
export function t(key: TextKey, vars?: Vars): string {
  return fill((cat[key] as string | undefined) ?? (en[key] as string), vars);
}

/** Translate a plural message; the count goes in `{n}`. */
export function tn(key: PluralKey, n: number, vars?: Vars): string {
  const p = (cat[key] ?? en[key]) as Plural;
  const form = p[pr.select(n)] ?? p.other;
  return fill(form, { ...vars, n });
}

/** Look up a key built at runtime (achievement ids, item ids, ...). Falls back to the key itself. */
export function tKey(key: string, vars?: Vars): string {
  const msg = (cat as Record<string, unknown>)[key] ?? (en as Record<string, unknown>)[key];
  return typeof msg === 'string' ? fill(msg, vars) : key;
}

export function fmtNum(n: number): string {
  return nf.format(n);
}

/** `fraction` is 0..1. */
export function fmtPercent(fraction: number): string {
  return new Intl.NumberFormat(INTL_TAG[current], { style: 'percent', maximumFractionDigits: 0 }).format(fraction);
}

/** m:ss clock time, digits in the current locale's numbering system. */
export function fmtTime(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const two = new Intl.NumberFormat(INTL_TAG[current], { minimumIntegerDigits: 2, useGrouping: false });
  return `${nf.format(Math.floor(s / 60))}:${two.format(s % 60)}`;
}

/** Format a local calendar date (0-based month). Built with the local-time constructor, never parsed from ISO. */
export function fmtDate(year: number, month: number, day: number, opts: Intl.DateTimeFormatOptions): string {
  const k = JSON.stringify(opts);
  let f = dtf.get(k);
  if (!f) dtf.set(k, (f = new Intl.DateTimeFormat(INTL_TAG[current], opts)));
  return f.format(new Date(year, month, day));
}

/** Narrow weekday initials starting on Sunday (the archive grid's first column). */
export function weekdayInitials(): string[] {
  // 2023-01-01 was a Sunday.
  return Array.from({ length: 7 }, (_, i) => fmtDate(2023, 0, 1 + i, { weekday: 'narrow' }));
}
