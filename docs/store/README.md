# Localized store listings

English is the source: [`../STORE_LISTING.md`](../STORE_LISTING.md). One file per language:

| Locale | File | Play Console | App Store Connect |
|---|---|---|---|
| Arabic | [`ar.md`](ar.md) | `ar` | Arabic |
| Spanish | [`es.md`](es.md) | `es-419` (+ copy to `es-ES`) | Spanish (Mexico) + Spanish (Spain) |
| French | [`fr.md`](fr.md) | `fr-FR` (+ `fr-CA`) | French + French (Canada) |
| Brazilian Portuguese | [`pt-BR.md`](pt-BR.md) | `pt-BR` | Portuguese (Brazil) |

- The app name on the device stays **Shoo!** in every language (Android `values-<lang>/strings.xml`,
  iOS `<lang>.lproj/InfoPlist.strings`). Only the store title adds a translated descriptor.
- Limits: title 30, iOS subtitle 30, Play short description 80, iOS keywords 100 (comma-separated,
  no spaces). Check with `node scripts/store-lengths.mjs`.
- Screenshot captions are listed per language; `npm run screenshots` still renders the English UI, so
  re-shoot after switching the in-app language (Settings → Language) if you want localized shots.
- Lines marked **(review)** should be checked by a native speaker before publishing.
