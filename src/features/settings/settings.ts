import { version } from '../../../package.json';
import { LOCALE_NAMES, LOCALES, fmtPercent, isLocale, t } from '../../i18n';
import type { SaveData } from '../../platform/storage';
import { prefsOf, resetProgress, type Prefs } from './prefs';

type BoolKey = { [K in keyof Prefs]: Prefs[K] extends boolean ? K : never }[keyof Prefs];
type VolKey = 'sfxVol' | 'musicVol';

export const PRIVACY_URL = 'https://dev-husam.github.io/shoo/privacy.html';

/**
 * The #settings screen. Markup lives in index.html; rows are found by
 * data-pref / data-vol / name="motion" so adding a row needs no JS changes.
 */
export class SettingsScreen {
  private root: HTMLElement;

  constructor(
    private save: SaveData,
    private hooks: {
      changed(key: keyof Prefs, prefs: Prefs): void;
      reset(): void;
      click(): void;
    },
  ) {
    this.root = document.getElementById('settings')!;
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('[data-pref]')) {
      b.addEventListener('click', () => this.flip(b.dataset.pref as BoolKey));
    }
    for (const r of this.root.querySelectorAll<HTMLInputElement>('[data-vol]')) {
      r.addEventListener('input', () => this.set(r.dataset.vol as VolKey, Number(r.value) / 100));
    }
    for (const r of this.root.querySelectorAll<HTMLInputElement>('input[name="motion"]')) {
      r.addEventListener('change', () => r.checked && this.set('reduceMotion', r.value as Prefs['reduceMotion']));
    }
    const lang = document.getElementById('set-lang') as HTMLSelectElement;
    lang.addEventListener('change', () => this.set('lang', isLocale(lang.value) ? lang.value : 'system'));
    const confirm = document.getElementById('reset-confirm')!;
    document.getElementById('btn-reset')!.addEventListener('click', () => {
      this.hooks.click();
      confirm.hidden = false;
      document.getElementById('btn-reset-no')!.focus();
    });
    document.getElementById('btn-reset-no')!.addEventListener('click', () => {
      this.hooks.click();
      confirm.hidden = true;
      document.getElementById('btn-reset')!.focus();
    });
    document.getElementById('btn-reset-yes')!.addEventListener('click', () => {
      resetProgress(this.save);
      confirm.hidden = true;
      this.hooks.reset();
      document.getElementById('reset-done')!.textContent = t('set.resetDone');
    });
    const link = document.getElementById('privacy-link') as HTMLAnchorElement;
    link.href = PRIVACY_URL;
  }

  /** Sync every control to the saved values. */
  render(): void {
    const p = prefsOf(this.save);
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('[data-pref]')) {
      b.setAttribute('aria-checked', String(p[b.dataset.pref as BoolKey]));
    }
    for (const r of this.root.querySelectorAll<HTMLInputElement>('[data-vol]')) {
      const key = r.dataset.vol as VolKey;
      r.value = String(Math.round(p[key] * 100));
      r.setAttribute('aria-valuetext', fmtPercent(p[key]));
      // Volume sliders are only meaningful while their channel is on.
      r.disabled = !p[key === 'sfxVol' ? 'sound' : 'music'];
    }
    for (const r of this.root.querySelectorAll<HTMLInputElement>('input[name="motion"]')) {
      r.checked = r.value === p.reduceMotion;
    }
    // Language picker: "Automatic" plus each language in its own name (rebuilt so "Automatic" is translated).
    const lang = document.getElementById('set-lang') as HTMLSelectElement;
    lang.replaceChildren(
      new Option(t('set.langAuto'), 'system'),
      ...LOCALES.map((l) => {
        const o = new Option(LOCALE_NAMES[l], l);
        o.lang = l;
        return o;
      }),
    );
    lang.value = p.lang;
    document.getElementById('app-version')!.textContent = t('set.version', { v: version });
    document.getElementById('reset-confirm')!.hidden = true;
    document.getElementById('reset-done')!.textContent = '';
  }

  private flip(key: BoolKey): void {
    this.set(key, !prefsOf(this.save)[key]);
  }

  private set<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
    (this.save as unknown as Record<string, unknown>)[key] = value;
    this.render();
    const p = prefsOf(this.save);
    this.hooks.changed(key, p);
    if (key !== 'sfxVol' && key !== 'musicVol') this.hooks.click();
  }
}
