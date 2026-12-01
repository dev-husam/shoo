import { htmlAttrs, t, type TextKey } from './index';

/**
 * Static markup in index.html names its strings with attributes:
 *   data-i18n="key"          → textContent
 *   data-i18n-label="key"    → aria-label
 *   data-i18n-role="key"     → aria-roledescription
 *   data-i18n-content="key"  → content (meta tags)
 * tests/i18n.test.ts checks every key used there exists in the catalogue.
 */
export const I18N_ATTRS = {
  'data-i18n': null,
  'data-i18n-label': 'aria-label',
  'data-i18n-role': 'aria-roledescription',
  'data-i18n-content': 'content',
} as const;

/** Set <html lang/dir> and re-translate every tagged element. Call again after a language change. */
export function applyLocale(doc: Document = document): void {
  const { lang, dir } = htmlAttrs();
  doc.documentElement.lang = lang;
  doc.documentElement.dir = dir;
  for (const [attr, target] of Object.entries(I18N_ATTRS)) {
    for (const el of doc.querySelectorAll<HTMLElement>(`[${attr}]`)) {
      const text = t(el.getAttribute(attr) as TextKey);
      if (target) el.setAttribute(target, text);
      else el.textContent = text;
    }
  }
}
