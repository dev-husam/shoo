import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { dailyShareText } from '../src/core/share';
import { ACHIEVEMENTS, achievementText } from '../src/features/achievements/achievements';
import { prefsOf, resetProgress } from '../src/features/settings/prefs';
import { CHAPTER_NAMES, catalog } from '../src/features/progression/economy';
import {
  LOCALES,
  detectLocale,
  getCatalog,
  loadLocale,
  fmtTime,
  htmlAttrs,
  isRtl,
  resolveLocale,
  setLocale,
  t,
  tKey,
  tn,
  type Catalog,
  type Locale,
  type Plural,
} from '../src/i18n';
import { I18N_ATTRS } from '../src/i18n/dom';
import { en } from '../src/i18n/locales/en';
import { defaultSave } from '../src/platform/storage';

const TAG: Record<Locale, string> = { en: 'en', ar: 'ar', es: 'es', fr: 'fr', 'pt-BR': 'pt-BR' };
const placeholders = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const forms = (v: string | Plural): string[] => (typeof v === 'string' ? [v] : Object.values(v));

const CATALOGS = {} as Record<Locale, Catalog>;
beforeAll(async () => {
  for (const l of LOCALES) {
    expect(await loadLocale(l), l).toBe(true);
    CATALOGS[l] = getCatalog(l)!;
  }
});
afterEach(() => setLocale('en'));

describe('catalogues', () => {
  it('every locale has exactly the English keys, with matching shapes', () => {
    const keys = Object.keys(en).sort();
    for (const l of LOCALES) {
      const cat = CATALOGS[l] as Record<string, string | Plural>;
      expect(Object.keys(cat).sort(), l).toEqual(keys);
      for (const k of keys) {
        const ref = (en as Record<string, string | Plural>)[k];
        expect(typeof cat[k], `${l} ${k}`).toBe(typeof ref);
        for (const f of forms(cat[k])) expect(f.trim(), `${l} ${k} is empty`).not.toBe('');
      }
    }
  });

  it('plural entries cover every CLDR category of their language', () => {
    for (const l of LOCALES) {
      const needed = new Intl.PluralRules(TAG[l]).resolvedOptions().pluralCategories;
      for (const [k, v] of Object.entries(CATALOGS[l])) {
        if (typeof v === 'string') continue;
        for (const c of needed) expect((v as Plural)[c], `${l} ${k}.${c}`).toBeTypeOf('string');
      }
    }
  });

  it('translations use the same placeholders as English (plural forms may spell out {n})', () => {
    for (const l of LOCALES) {
      for (const [k, v] of Object.entries(CATALOGS[l])) {
        const ref = (en as Record<string, string | Plural>)[k];
        const allowed = new Set([...forms(ref).flatMap(placeholders), ...(typeof ref === 'string' ? [] : ['n'])]);
        if (typeof v === 'string') expect(placeholders(v), `${l} ${k}`).toEqual(placeholders(ref as string));
        else for (const f of forms(v)) for (const p of placeholders(f)) expect(allowed.has(p), `${l} ${k}: {${p}}`).toBe(true);
      }
    }
  });

  it('every data-i18n key in index.html exists as a plain string', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const used = Object.keys(I18N_ATTRS).flatMap((a) => [...html.matchAll(new RegExp(`${a}="([^"]+)"`, 'g'))].map((m) => m[1]));
    expect(used.length).toBeGreaterThan(40);
    for (const k of used) expect(typeof (en as Record<string, unknown>)[k], k).toBe('string');
  });

  it('runtime-built keys (achievements, items, chapters) all exist', () => {
    for (const l of LOCALES) {
      setLocale(l);
      for (const a of ACHIEVEMENTS) {
        expect(achievementText(a.id).title, `${l} ach.${a.id}`).not.toBe(`ach.${a.id}`);
        expect(achievementText(a.id).hint, `${l} ach.${a.id}.hint`).not.toBe(`ach.${a.id}.hint`);
      }
      for (const kind of ['skin', 'theme'] as const) {
        for (const item of catalog(kind)) expect(tKey(`item.${kind}.${item.id}`)).not.toBe(`item.${kind}.${item.id}`);
      }
      CHAPTER_NAMES.forEach((_, i) => expect(tKey(`chapter.${i}`)).not.toBe(`chapter.${i}`));
    }
  });
});

describe('plurals', () => {
  it('Arabic picks all six forms', () => {
    setLocale('ar');
    expect(tn('stars', 0)).toBe('بلا نجوم');
    expect(tn('stars', 1)).toBe('نجمة واحدة');
    expect(tn('stars', 2)).toBe('نجمتان');
    expect(tn('stars', 3)).toBe('3 نجوم');
    expect(tn('stars', 10)).toBe('10 نجوم');
    expect(tn('stars', 11)).toBe('11 نجمة');
    expect(tn('stars', 100)).toBe('100 نجمة');
    const rules = new Intl.PluralRules('ar');
    expect([0, 1, 2, 3, 11, 100].map((n) => rules.select(n))).toEqual(['zero', 'one', 'two', 'few', 'many', 'other']);
  });

  it('English, French and Portuguese differ on zero', () => {
    expect(tn('bumps', 0)).toBe('0 bumps');
    expect(tn('bumps', 1)).toBe('1 bump');
    setLocale('fr');
    expect(tn('bumps', 0)).toBe('0 bonk');
    setLocale('pt-BR');
    expect(tn('hints', 0)).toBe('0 dica');
    expect(tn('hints', 2)).toBe('2 dicas');
  });

  it('interpolates and formats numbers per locale', () => {
    expect(t('level', { n: 12345 })).toBe('Level 12,345');
    setLocale('es');
    expect(tn('coins', 12345)).toBe('12.345 monedas');
    setLocale('ar');
    // Arabic is pinned to Western digits whatever the ICU default.
    expect(t('level', { n: 12 })).toBe('المستوى 12');
    expect(fmtTime(65_000)).toBe('1:05');
  });
});

describe('locale selection + direction', () => {
  it('detects from navigator.languages, falling back to English', () => {
    expect(detectLocale(['ar-SA', 'en'])).toBe('ar');
    expect(detectLocale(['es-MX'])).toBe('es');
    expect(detectLocale(['fr-CA'])).toBe('fr');
    expect(detectLocale(['pt-PT'])).toBe('pt-BR');
    expect(detectLocale(['de-DE', 'fr'])).toBe('fr');
    expect(detectLocale(['de-DE'])).toBe('en');
    expect(detectLocale([])).toBe('en');
  });

  it('a saved override beats the device; junk falls back to the device', () => {
    expect(resolveLocale('fr', ['ar'])).toBe('fr');
    expect(resolveLocale('system', ['ar'])).toBe('ar');
    expect(resolveLocale('klingon', ['es'])).toBe('es');
    expect(resolveLocale(undefined, ['en-GB'])).toBe('en');
  });

  it('a lazily loaded catalogue is used after setLocale', async () => {
    expect(await loadLocale('fr')).toBe(true);
    setLocale('fr');
    expect(t('nav.settings')).toBe(CATALOGS.fr['nav.settings']);
  });

  it('Arabic is right-to-left, the rest left-to-right', () => {
    expect(htmlAttrs('ar')).toEqual({ lang: 'ar', dir: 'rtl' });
    for (const l of LOCALES.filter((x) => x !== 'ar')) expect(htmlAttrs(l)).toEqual({ lang: l, dir: 'ltr' });
    setLocale('ar');
    expect(isRtl()).toBe(true);
    expect(htmlAttrs()).toEqual({ lang: 'ar', dir: 'rtl' });
  });

  it('the language is a setting: validated, and kept by Reset progress', () => {
    const s = { ...defaultSave(), level: 9, lang: 'ar' as const };
    expect(prefsOf(s).lang).toBe('ar');
    expect(prefsOf({ ...s, lang: 'xx' as unknown as 'ar' }).lang).toBe('system');
    expect(prefsOf(defaultSave()).lang).toBe('system');
    resetProgress(s);
    expect(s.level).toBe(1);
    expect(s.lang).toBe('ar');
  });
});

describe('localized share card', () => {
  const base = { number: 12, stars: 2, bumps: 3, hints: 1, ms: 61_000, streak: 4, log: [1, 0, 2, 3, 1, 1, 1, 1, 1, 1, 1] };

  it('translates the text but keeps the brand prefix, grid and URL', () => {
    const enLines = dailyShareText(base).split('\n');
    for (const l of LOCALES) {
      setLocale(l);
      const lines = dailyShareText(base).split('\n');
      expect(lines[0].startsWith('Shoo! '), l).toBe(true);
      expect(lines[0].endsWith('⭐⭐☆'), l).toBe(true);
      expect(lines.slice(2, 4), l).toEqual(enLines.slice(2, 4)); // emoji grid
      expect(lines.at(-1), l).toBe('https://dev-husam.github.io/shoo/');
    }
    setLocale('ar');
    expect(dailyShareText(base)).toContain('Shoo! تحدي اليوم #12');
    expect(dailyShareText(base)).toContain('🔥 سلسلة 4 أيام');
  });
});
