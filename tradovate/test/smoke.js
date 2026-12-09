// Smoke test for the Tradovate indicators, run with: node tradovate/test/smoke.js
//
// Tradovate's own helper modules (./tools/predef, ./tools/meta,
// ./tools/graphics) only exist inside Tradovate, so this swaps in small
// stand-ins from test/tools/ and feeds each indicator made-up 1-minute bars,
// calling map() twice per bar the way a live bar is recalculated on each tick.
// It checks that every indicator loads and returns numbers or drawings; it
// can't show how anything looks on a chart.

const Module = require("module");
const path = require("path");
const fs = require("fs");
const assert = require("assert");

const STUBS = path.join(__dirname, "tools");
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
    const m = /^\.\/tools\/(\w+)$/.exec(request);
    if (m) return path.join(STUBS, m[1] + ".js");
    return resolve.call(this, request, parent, ...rest);
};

// n one-minute bars from `start`: price drifts in a slow wave, every third bar
// leans to buyers, and every 50th bar has a volume spike
function makeBars(n, start) {
    const bars = [];
    for (let i = 0; i < n; i++) {
        const t = start + i * 60000;
        const mid = 100 + 3 * Math.sin(i / 40);
        const volume = i % 50 === 25 ? 4000 : 1000;
        const buys = i % 3 === 0 ? volume * 0.7 : volume * 0.45;
        const half = i % 37 === 0 ? 2 : 0.5;
        bars.push({
            timestamp: () => new Date(t),
            open: () => mid, high: () => mid + half, low: () => mid - half, close: () => mid + 0.1,
            volume: () => volume,
            offerVolume: () => buys,
            bidVolume: () => volume - buys,
            isLast: () => i === n - 1,
            index: () => i
        });
    }
    return bars;
}

// A New York day of 1-minute bars, 08:00 to 19:00 (13:00 to 00:00 UTC in
// December): covers the London close, the 09:30-16:00 cash session and the
// 18:00 session open.
const DAY_START = Date.UTC(2026, 11, 7, 13, 0);
const bars = makeBars(660, DAY_START);
// Some indicators look at the clock (which session is current, whether the
// live bar is about to close), so pin it to 30 seconds into the last bar.
Date.now = () => DAY_START + 659 * 60000 + 30000;
const dir = path.join(__dirname, "..", "indicators");
let failed = 0;

for (const file of fs.readdirSync(dir).filter(f => f.endsWith(".js")).sort()) {
    try {
        const ind = require(path.join(dir, file));
        assert.ok(ind.name && ind.calculator, "exports a name and a calculator");
        const calc = new ind.calculator();
        calc.props = {};
        for (const [key, spec] of Object.entries(ind.params || {})) {
            if (spec && "def" in spec) calc.props[key] = spec.def;
        }
        if (calc.init) calc.init();
        let shown = 0, lastShown = null;
        bars.forEach((bar, i) => {
            calc.map(bar, i, bars);
            const out = calc.map(bar, i, bars) || {};
            const numbers = Object.entries(out).filter(([k]) => k !== "graphics");
            for (const [k, v] of numbers) {
                assert.ok(Number.isFinite(v), `bar ${i}: ${k} is a number (got ${v})`);
            }
            const drawings = out.graphics ? out.graphics.items.length : 0;
            if (numbers.length || drawings) {
                shown++;
                lastShown = { i, numbers, drawings };
            }
        });
        assert.ok(shown > 0, "plotted or drew something on at least one bar");
        const summary = lastShown.numbers.map(([k, v]) => `${k}=${+v.toFixed(2)}`);
        if (lastShown.drawings) summary.push(`${lastShown.drawings} drawing(s)`);
        console.log(`ok    ${file}  showed on ${shown}/${bars.length} bars; bar ${lastShown.i}: ${summary.join(" ")}`);
    } catch (err) {
        failed++;
        console.log(`FAIL  ${file}  ${err.message}`);
    }
}

process.exit(failed ? 1 : 0);
