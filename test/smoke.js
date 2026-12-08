// Smoke test for the indicators, run with: node test/smoke.js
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

// n one-minute bars from `start`; every third bar leans to buyers
function makeBars(n, start) {
    const bars = [];
    for (let i = 0; i < n; i++) {
        const t = start + i * 60000;
        const volume = i === n - 5 ? 4000 : 1000;
        const buys = i % 3 === 0 ? volume * 0.7 : volume * 0.45;
        const high = 100 + (i === n - 3 ? 4 : 1);
        bars.push({
            timestamp: () => new Date(t),
            open: () => 100, high: () => high, low: () => 100, close: () => 100.5,
            volume: () => volume,
            offerVolume: () => buys,
            bidVolume: () => volume - buys,
            isLast: () => i === n - 1,
            index: () => i
        });
    }
    return bars;
}

// 40 bars spanning the 18:00 New York session open (23:00 UTC in December)
const bars = makeBars(40, Date.UTC(2026, 11, 7, 22, 40));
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
        let out;
        bars.forEach((bar, i) => {
            calc.map(bar, i, bars);
            out = calc.map(bar, i, bars);
        });
        const numbers = Object.entries(out || {}).filter(([k]) => k !== "graphics");
        const drawings = out && out.graphics ? out.graphics.items.length : 0;
        assert.ok(numbers.length > 0 || drawings > 0, "last bar has plotted values or drawings");
        for (const [k, v] of numbers) assert.ok(Number.isFinite(v), `${k} is a number (got ${v})`);
        const summary = numbers.map(([k, v]) => `${k}=${+v.toFixed(2)}`);
        if (drawings) summary.push(`${drawings} drawing(s)`);
        console.log(`ok    ${file}  ${summary.join(" ")}`);
    } catch (err) {
        failed++;
        console.log(`FAIL  ${file}  ${err.message}`);
    }
}

process.exit(failed ? 1 : 0);
