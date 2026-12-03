# Floss List

A phone app for cross-stitchers: keeps your patterns, turns their DMC floss keys into a shopping list (what you need minus what you own), tracks your stash, suggests close stash colors when you're missing one, shows the chart and a stitched preview, and works offline.

Everything is stored on the phone in the browser's own storage. Nothing is uploaded anywhere. Use **Backup & settings** (the gear) to save a backup file now and then.

## Install on a phone

Open the site, then:
- **iPhone (Safari):** Share → Add to Home Screen. Always open it from the home screen icon afterwards.
- **Android (Chrome):** gear → Install app, or the browser menu → Install app.

## How it works

- `index.html` — the whole app (no build step, no framework).
- `store.js` — saves patterns, stash and files in IndexedDB; backup/restore as one JSON file.
- `dmc.js` — DMC color numbers, names and approximate screen colors (from [adrianj/CrossStitchCreator](https://github.com/adrianj/CrossStitchCreator) via [sharlagelfand/dmc](https://github.com/sharlagelfand/dmc)).
- `vendor/` — [pdf.js](https://github.com/mozilla/pdf.js) 3.11.174 legacy build (Apache-2.0, see `vendor/pdfjs-LICENSE`), used to read the floss key out of pattern PDFs on the phone.
- `sw.js` — offline support. Bump `VERSION` in it whenever you publish a change.

Run it locally with any static server, e.g. `python -m http.server 8820`.
