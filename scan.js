// Receipt scanning: on-device text recognition (Tesseract.js) plus a parser that
// turns the recognised text into items, subtotal, tax and total.
// Everything runs in the browser; the photo never leaves the phone.
(function () {
  const BASE = 'vendor/tesseract/';
  let workerPromise = null;
  let progressCb = () => {};

  function loadScript(src) {
    return new Promise((ok, fail) => {
      if (window.Tesseract) return ok();
      const s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = () => fail(new Error('Could not load the receipt reader'));
      document.head.appendChild(s);
    });
  }

  async function getWorker() {
    if (!workerPromise) {
      workerPromise = (async () => {
        progressCb('Loading the receipt reader', 0);
        await loadScript(BASE + 'tesseract.min.js');
        const w = await window.Tesseract.createWorker('eng', 1, {
          workerPath: BASE + 'worker.min.js',
          corePath: BASE + 'core',
          langPath: BASE + 'lang',
          workerBlobURL: false,
          logger: m => {
            const p = typeof m.progress === 'number' ? m.progress : 0;
            if (m.status === 'recognizing text') progressCb('Reading the receipt', p);
            else progressCb('Loading the receipt reader', p);
          }
        });
        await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
        return w;
      })();
      workerPromise.catch(() => { workerPromise = null; });
    }
    return workerPromise;
  }

  // Shrink big phone photos, convert to greyscale and stretch the contrast.
  async function prepare(file) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const long = Math.max(bmp.width, bmp.height);
    const scale = Math.min(1, 2200 / long) * (Math.min(bmp.width, bmp.height) < 900 ? 1.6 : 1);
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    const img = x.getImageData(0, 0, w, h), d = img.data;
    const hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) {
      const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0;
      d[i] = g; hist[g]++;
    }
    // ignore the darkest and lightest 1% when stretching
    const n = w * h; let lo = 0, hi = 255, acc = 0;
    while (lo < 255 && (acc += hist[lo]) < n * 0.01) lo++;
    acc = 0; while (hi > 0 && (acc += hist[hi]) < n * 0.01) hi--;
    const span = Math.max(1, hi - lo);
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.max(0, Math.min(255, (d[i] - lo) * 255 / span));
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    x.putImageData(img, 0, 0);
    return c;
  }

  // ---------- Parsing ----------
  const SKIP = /\b(cash|change|visa|master ?card|mc|amex|american express|discover|debit|credit|card|payment|paid|tender(ed)?|auth|approv|balance|amount due|due|tel|phone|www|thank)\b/i;
  const SUBTOTAL = /\b(sub\s*-?\s*total|subtotal|sub tl|food\s*&?\s*bev(erage)?\s*total)\b/i;
  const TAX = /\b(tax|vat|gst|hst)\b/i;
  const TIP = /\b(tip|gratuity)\b/i;
  const TOTAL = /\b(total|amount|amt)\b/i;
  // a price-like ending with one or two characters that could not be read, such as "-3.e0"
  const SUSPECT = /(-?\$?\s?-?\d[0-9A-Za-z]{0,3}[.,]\s?[0-9A-Za-z]{2})\s*[A-Z]{0,2}\s*$/;
  const PRICE = /(-?\$?\s?-?\d{1,4}(?:[.,]\s?\d{2}))\s*-?\s*[A-Za-z]{0,2}\s*$/;

  function fixDigits(s) {
    // common misreads inside numbers
    return s.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
  }

  function toNumber(tok) {
    let t = fixDigits(tok).replace(/[$\s]/g, '');
    const neg = /-/.test(t);
    t = t.replace(/-/g, '').replace(',', '.');
    const v = Number(t);
    return Number.isFinite(v) ? (neg ? -v : v) : null;
  }

  function cleanName(s) {
    return s.replace(/[$€£]/g, '')
      .replace(/[._~\-=*#:|]{2,}/g, ' ')
      .replace(/^[^A-Za-z0-9]+/, '')
      .replace(/[^A-Za-z0-9)%]+$/, '')
      .replace(/\s{2,}/g, ' ')
      .replace(/\b0(?=[A-Z])/g, 'O') // "0J Large" -> "OJ Large"
      .trim();
  }

  function parse(text) {
    const out = { items: [], subtotal: null, tax: null, total: null, lines: 0 };
    for (const raw of String(text).split(/\r?\n/)) {
      const line = raw.replace(/\s+/g, ' ').trim();
      if (line.length < 3) continue;
      // price token at the end of the line; tolerate a misread digit like 1O.5O
      const fixedEnd = line.replace(/([0-9OoIlS]{1,4}[.,]\s?[0-9OoIlS]{2})(\s*[A-Za-z]{0,2})$/, (m, a, b) => fixDigits(a) + b);
      let m = fixedEnd.match(PRICE), price = m ? toNumber(m[1]) : null;
      if (!m || price === null) {
        // keep the line with an unreadable price, so the person sees it and fixes it
        const s = fixedEnd.match(SUSPECT);
        if (!s) continue;
        const lab = fixedEnd.slice(0, s.index), nm = cleanName(lab);
        if (SUBTOTAL.test(lab) || TAX.test(lab) || TOTAL.test(lab) || TIP.test(lab) || SKIP.test(lab) || !/[A-Za-z]{2,}/.test(nm)) continue;
        out.items.push({ name: nm, price: null, raw: s[1].replace(/\s/g, '') });
        continue;
      }
      if (Math.abs(price) > 5000) continue;
      const label = fixedEnd.slice(0, m.index);
      const name = cleanName(label);
      out.lines++;
      if (SUBTOTAL.test(label)) { out.subtotal = price; continue; }
      if (TIP.test(label)) continue;
      if (TAX.test(label)) { out.tax = (out.tax || 0) + price; continue; }
      if (TOTAL.test(label)) { out.total = price; continue; }
      if (SKIP.test(label)) continue;
      if (!/[A-Za-z]{2,}/.test(name)) continue;
      out.items.push({ name, price });
    }
    if (out.tax !== null) out.tax = Math.round(out.tax * 100) / 100;
    return out;
  }

  async function read(file, onProgress) {
    progressCb = onProgress || (() => {});
    const [w, canvas] = await Promise.all([getWorker(), prepare(file)]);
    progressCb('Reading the receipt', 0);
    const { data } = await w.recognize(canvas);
    return { text: data.text, ...parse(data.text) };
  }

  window.ReceiptScan = { read, parse };
})();
