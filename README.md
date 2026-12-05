# Tip Calculator

A small installable web app: enter the bill, add sales tax by US state, pick a tip and split it.
Works offline after the first visit.

- Sales tax rates: Tax Foundation, "State and Local Sales Tax Rates, Midyear 2026" (as of July 1, 2026).
  They are state averages; your city's rate or a restaurant meals tax may differ, so the rate can be edited in the app.
- Files: `index.html` (the app), `manifest.webmanifest` (name and icons for installing), `sw.js` (offline support), `icons/`.
- When you change any file, bump `VERSION` in `sw.js` so installed copies update.
