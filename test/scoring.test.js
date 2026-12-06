const assert = require("assert");
const S = require("../public/scoring.js");
const W = 200;
function img(fn) { const d = new Uint8ClampedArray(W * W * 4); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const c = fn(x, y), i = (y * W + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; } return d; }
const T = "#2662D9", t = [0x26, 0x62, 0xD9], dark = [0x13, 0x31, 0x6C], light = [0x93, 0xB0, 0xEC], red = [200, 40, 40];
const score = fn => S.analyze(img(fn), W, T).score;

assert.strictEqual(Math.round(score(() => t)), 100, "tačna boja = 100%");
assert.ok(score((x) => x < W * .75 ? t : red) > 90, "75% tačna boja");
assert.ok(Math.abs(score((x) => x < W / 2 ? t : red) - 75) < 3, "50% tačna boja = ~75%");
assert.ok(score((x) => x < W / 2 ? dark : light) < 25, "tamna + svijetla se NE miješaju u traženu");
assert.strictEqual(score(() => red), 0, "druga boja = 0%");
assert.strictEqual(score(() => [0, 0, 0]), 0, "crno = 0%");
console.log("Svi testovi bodovanja prolaze.");
