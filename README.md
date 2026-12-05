# Tip Calculator

A small installable web app: enter the bill, add sales tax by US state, pick a tip and split it.
You can also photograph the receipt: the app reads the items, prices and tax on the phone itself
(the photo is never uploaded). Works offline after the first visit, and scanning works offline after the first scan.

- Sales tax rates: Tax Foundation, "State and Local Sales Tax Rates, Midyear 2026" (as of July 1, 2026).
  They are state averages; your city's rate or a restaurant meals tax may differ, so the rate can be edited in the app.
- Receipt reading uses [Tesseract.js](https://github.com/naptha/tesseract.js) 7.0.0 (Apache-2.0) with its English data
  (`@tesseract.js-data/eng` 1.0.0, MIT), bundled in `vendor/tesseract/` and only downloaded when you first scan.
  It can misread prices, so every item stays editable, unreadable prices are flagged in red, and the app warns
  when the items don't add up to the receipt's subtotal.
- Files: `index.html` (the app), `scan.js` (receipt reading), `manifest.webmanifest` (name and icons for installing),
  `sw.js` (offline support), `icons/`, `vendor/`.
- When you change any file, bump `VERSION` in `sw.js` so installed copies update.
