/* Bodovanje boje - čista funkcija (radi u pregledniku i u Node testovima). */
(function (root) {
  function hexRgb(hex) { return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); }
  function rgbToLab(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const lin = v => v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92;
    r = lin(r); g = lin(g); b = lin(b);
    let x = (r * .4124 + g * .3576 + b * .1805) / .95047;
    let y = r * .2126 + g * .7152 + b * .0722;
    let z = (r * .0193 + g * .1192 + b * .9505) / 1.08883;
    const f = v => v > 0.008856 ? Math.cbrt(v) : (7.787 * v + 16 / 116);
    x = f(x); y = f(y); z = f(z);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  // Razlika boja: svjetlina računa manje (0.6) od nijanse i zasićenosti.
  function dE(a, b) { return Math.sqrt((0.6 * (a[0] - b[0])) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2); }

  // data: RGBA niz (kao iz canvasa), W: širina=visina kvadratne slike.
  function analyze(data, W, targetHex) {
    const tl = rgbToLab(...hexRgb(targetHex));
    const s0 = Math.floor(W * .2), e0 = Math.floor(W * .8);
    const bins = new Map(); const labs = [];
    for (let y = s0; y < e0; y += 3) for (let x = s0; x < e0; x += 3) {
      const i = (y * W + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
      const lum = (r + g + b) / 3; if (lum < 12 || lum > 248) continue;
      const lab = rgbToLab(r, g, b);
      const k = Math.floor(lab[0] / 10) + "," + Math.floor(lab[1] / 10) + "," + Math.floor(lab[2] / 10);
      const c = bins.get(k) || { n: 0, r: 0, g: 0, b: 0 }; c.n++; c.r += r; c.g += g; c.b += b; bins.set(k, c); labs.push(lab);
    }
    let best = null; for (const c of bins.values()) if (!best || c.n > best.n) best = c;
    if (!best) return { score: 0, foundHex: null, match: 0, share: 0, samples: 0 };
    const rgb = [best.r, best.g, best.b].map(v => Math.round(v / best.n));
    const foundHex = "#" + rgb.map(v => v.toString(16).padStart(2, "0")).join("").toUpperCase();
    const match = Math.max(0, 100 - dE(rgbToLab(...rgb), tl) * 1.9);          // koliko je dominantna boja blizu tražene
    const share = labs.filter(l => dE(l, tl) < 20).length / labs.length * 100;  // udio piksela blizu tražene
    return { score: Math.max(0, Math.min(100, match * .5 + share * .5)), foundHex, match, share, samples: labs.length };
  }
  const api = { analyze, hexRgb, rgbToLab, dE };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Scoring = api;
})(typeof window !== "undefined" ? window : globalThis);
