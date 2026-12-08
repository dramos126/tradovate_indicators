// Levels for Tradovate: Asia High/Low, London High/Low, 15-minute Opening
// Range, Previous Day High/Low
//
// One indicator, eight sets of levels. Each set has its own checkbox in the
// settings (showAsia, showLondon, showORB, showPrevDay, showPDC,
// showNYSession, showNYClose, showSession, showPrevWeek, showCurWeek).
//
// - Asia High/Low: high and low of the Asia session (default 18:00-03:00).
//   Appears on the first bar after Asia closes.
// - London High/Low: high and low of the London session (default 03:00-08:00
//   New York time). Appears on the first bar after London closes.
// - Opening range: high, low and midline of the first 15 minutes (default
//   09:30-09:45). Appears on the first bar after the range closes. Hidden on
//   timeframes whose bars don't fit the range (anything over 15 minutes, and
//   odd ones like 10m).
// - Previous day High/Low: high and low of the previous day's New York cash
//   session (default 09:30-16:00). Appears from 09:30.
// - NY session High/Low (overnight): the high and low of the New York cash
//   session that just finished, shown from the 18:00 reopen through Asia and
//   London. At 09:30 they hand over to the Previous day lines (same prices).
// - NY Close (overnight): the closing price of that same cash session, shown
//   over the same hours. Own checkbox (showNYClose). At 09:30 it hands over
//   to the Previous day close line, PDC (same price, checkbox showPDC).
// - Session High/Low: the running high and low of the current futures session
//   (from the 18:00 reopen), drawn as one flat line each across the chart at
//   the current value; the whole line moves when a new extreme is made
//   (sessionFlat). Turn that off for stepped lines that trace how the
//   high/low developed bar by bar.
// - Weekly levels (charts of 1 hour and larger only): the previous week's
//   open, high, low and close (PWO, PWH, PWL, PWC), and the current week's
//   open plus its running high and low. A week runs from Sunday 18:00 to
//   Friday 17:00 New York time. With weeklyFlat on, each weekly level is one
//   line across the full width of the chart.
// - On charts of 1 hour and larger, the short-term sets (Asia, London, opening
//   range, session high/low) are hidden, leaving the previous-day / NY levels
//   and the weekly levels.
// - Everything clears at the session end (default 17:00).
// - "labelOpacity" (default 20) sets how bright the label text is, so labels
//   stay readable while the lines stay faint. Line opacity is set per line in
//   Line Styles (all default to 10%); "opacity" (default 10) covers the flat
//   session lines and, with opacityControlsLines ticked, every line.
// - With extendRight on, every level continues from the newest bar to the
//   right edge of the chart. These extensions take their colour from each
//   set's label colour and their opacity from "opacity".
// - With currentSessionOnly on, levels are drawn for the current futures
//   session only (18:00 to 17:00); earlier days on the chart stay clean.
// - Labels whose levels sit at (nearly) the same price are placed side by
//   side instead of on top of each other.
// - Labels sit just right of the newest bar and move with it (labelAtRight).
//   Turn that off to draw them once per day where each set of lines starts.
//
// All times are New York (Eastern) time, whatever timezone the computer or
// chart is set to. Daylight saving is handled automatically.

const predef = require("./tools/predef");
const { px, du, op } = require("./tools/graphics");

// day-of-month of the n-th Sunday of a month (UTC calendar)
function nthSunday(year, month, n) {
    const firstDow = new Date(Date.UTC(year, month, 1)).getUTCDay();
    return 1 + ((7 - firstDow) % 7) + (n - 1) * 7;
}

// New York wall-clock time for an instant, as milliseconds on a UTC-style
// clock (plain date math, US DST rules)
function nyLocalMs(ms) {
    const year = new Date(ms).getUTCFullYear();
    const dstStart = Date.UTC(year, 2, nthSunday(year, 2, 2), 7);  // 2:00 EST, 2nd Sunday of March
    const dstEnd = Date.UTC(year, 10, nthSunday(year, 10, 1), 6);  // 2:00 EDT, 1st Sunday of November
    const offsetHours = (ms >= dstStart && ms < dstEnd) ? -4 : -5;
    return ms + offsetHours * 3600000;
}

const DAY_MS = 86400000;
const mod1440 = (m) => ((m % 1440) + 1440) % 1440;
// a numeric setting, or its default when the saved settings don't have it yet
const num = (v, def) => (v === undefined || v === null || !isFinite(Number(v))) ? def : Number(v);
const hm = (h, m, defH, defM) => num(h, defH) * 60 + num(m, defM);

// true when minute-of-day t is inside [start, end), allowing a window that wraps past midnight
function inWindow(t, start, end) {
    start = mod1440(start);
    end = mod1440(end);
    if (start === end) return false;
    return start < end ? (t >= start && t < end) : (t >= start || t < end);
}

const NAMED = { yellow: "#ffff00", white: "#ffffff", red: "#ff0000", green: "#008000",
    lime: "#00ff00", blue: "#0000ff", orange: "#ffa500", cyan: "#00ffff",
    magenta: "#ff00ff", gray: "#808080", grey: "#808080", black: "#000000" };

// Read a colour in whatever form the settings hand it over (name, #rgb,
// #rrggbb, #rrggbbaa, rgb()/rgba() text, or an {r,g,b} object) -> [r, g, b] 0-255
function toRgb(color) {
    if (color && typeof color === "object") {
        const pick = (k) => Number(color[k] !== undefined ? color[k] : color[k[0]]);
        let r = pick("red"), g = pick("green"), b = pick("blue");
        if ([r, g, b].every((v) => isFinite(v))) {
            if (r <= 1 && g <= 1 && b <= 1) { r *= 255; g *= 255; b *= 255; }
            return [r, g, b];
        }
        return null;
    }
    if (typeof color === "number" && isFinite(color)) {
        return [(color >> 16) & 255, (color >> 8) & 255, color & 255];
    }
    let c = String(color).trim().toLowerCase();
    if (NAMED[c]) c = NAMED[c];
    let m = /^#([0-9a-f])([0-9a-f])([0-9a-f])[0-9a-f]?$/.exec(c);
    if (m) return [parseInt(m[1] + m[1], 16), parseInt(m[2] + m[2], 16), parseInt(m[3] + m[3], 16)];
    m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})(?:[0-9a-f]{2})?$/.exec(c);
    if (m) return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
    m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(c);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
    return null;
}

// Dim a colour by blending it toward a black chart background, returned as a
// plain hex colour. (Tradovate label text does not accept transparent colours.)
// If the colour can't be read, the fallback colour is used instead.
function dimmed(color, pct, fallback) {
    const rgb = toRgb(color) || toRgb(fallback) || [255, 255, 255];
    let k = Number(pct);
    if (!isFinite(k)) k = 10;
    k = Math.max(0, Math.min(100, k)) / 100;
    const ch = (v) => ("0" + Math.round(Math.max(0, Math.min(255, v)) * k).toString(16)).slice(-2);
    return "#" + ch(rgb[0]) + ch(rgb[1]) + ch(rgb[2]);
}

// Where the labels go for this bar: a pixel offset right of the bar, or null
// for "no labels on this bar".
function labelOffset(props, d, ms, barDur, firstBar) {
    if (props.showLabels === false) return null;
    // (settings saved before this option existed leave it undefined: treat as on)
    if (props.labelAtRight !== false) {
        // Labels ride on the newest bar. A bar keeps whatever it drew last, so
        // in the final seconds before a bar closes the labels are left out;
        // otherwise every finished bar would keep its own copy.
        const isLast = typeof d.isLast === "function" && d.isLast();
        if (!isLast) return null;
        const now = Date.now();
        // The bar's timestamp is normally its start time; if it is ahead of
        // the clock it must be the end time instead.
        let barEnd = null;
        if (now < ms) barEnd = ms;
        else if (barDur !== null) barEnd = ms + barDur;
        let hideMs = Number(props.labelHideSeconds) * 1000;
        if (!isFinite(hideMs) || hideMs < 0) hideMs = 1000;
        if (barEnd !== null && now >= barEnd - hideMs && now < barEnd + 5000) return null;
        const off = Number(props.labelOffset);
        return isFinite(off) ? off : 20;
    }
    // once per day, on the first bar where the lines appear
    return firstBar ? 30 : null;
}

// True when this is the newest bar and it is not within a few seconds of
// closing. Anything drawn only on the newest bar has to be left out just before
// the bar closes, or the finished bar would keep its own copy.
function liveBarOpen(props, d, ms, barDur) {
    const isLast = typeof d.isLast === "function" && d.isLast();
    if (!isLast) return false;
    const now = Date.now();
    let barEnd = null;
    if (now < ms) barEnd = ms;
    else if (barDur !== null) barEnd = ms + barDur;
    let hideMs = Number(props.labelHideSeconds) * 1000;
    if (!isFinite(hideMs) || hideMs < 0) hideMs = 1000;
    return !(barEnd !== null && now >= barEnd - hideMs && now < barEnd + 5000);
}

// One flat line across the whole chart at a price, drawn on the newest bar
function flatItem(props, key, idx, price, color, fallbackColor, dashed) {
    return {
        tag: "LineSegments",
        key: key,
        lines: [{
            tag: "Line",
            a: { x: du(idx - 1), y: du(price) },
            b: { x: du(idx), y: du(price) },
            infiniteStart: true,
            infiniteEnd: true
        }],
        lineStyle: { lineWidth: 1, color: color || fallbackColor, opacity: num(props.opacity, 10), lineStyle: dashed ? 3 : 1 }
    };
}

// A line starting at the newest bar and running to the right edge of the chart
function rayItem(props, key, idx, price, color, fallbackColor, dashed) {
    return {
        tag: "LineSegments",
        key: key,
        lines: [{
            tag: "Line",
            a: { x: du(idx), y: du(price) },
            b: { x: du(idx + 1), y: du(price) },
            infiniteStart: false,
            infiniteEnd: true
        }],
        lineStyle: {
            lineWidth: 1,
            color: color || fallbackColor,
            opacity: num(props.opacity, 10),
            lineStyle: dashed ? 3 : 1
        }
    };
}

// A label waiting to be placed: laid out at the end of the bar so that labels
// at (nearly) the same price can be put side by side instead of on top of
// each other.
function labelItem(props, color, key, text, idx, price, side, offsetPx, fallbackColor) {
    let size = Number(props.labelSize);
    if (!isFinite(size) || size <= 0) size = 11;
    return {
        price: price,
        offsetPx: offsetPx,
        width: text.length * size * 0.62, // rough text width in pixels (bold)
        build: (xPx) => ({
            tag: "Text",
            key: key,
            // centred on the line, or just above it (high/mid) / below it (low)
            point: { x: op(du(idx), "+", px(xPx)), y: op(du(price), side, px(props.labelCentered !== false ? 0 : 9)) },
            text: text,
            style: { fontSize: size, fontWeight: "bold", fill: dimmed(color, num(props.labelOpacity, 20), fallbackColor) },
            // text sits to the right of its point, so every label starts at the same x
            textAlignment: "rightMiddle"
        })
    };
}

// Turn the waiting labels into drawings. Labels whose prices are within
// "closeBy" of each other form a group and are placed left to right.
function layoutLabels(labels, closeBy) {
    const sorted = labels.map((l, n) => ({ l: l, n: n })).sort((a, b) => (a.l.price - b.l.price) || (a.n - b.n));
    const out = [];
    let group = [];
    const flush = () => {
        if (!group.length) return;
        group.sort((a, b) => a.n - b.n); // keep the order the levels are listed in
        // every label starts at the same left edge; labels sharing a price follow on to the right
        let left = group[0].l.offsetPx;
        for (const g of group) {
            out.push(g.l.build(Math.round(left)));
            left += g.l.width + 10;
        }
        group = [];
    };
    for (const item of sorted) {
        if (group.length && item.l.price - group[group.length - 1].l.price > closeBy) flush();
        group.push(item);
    }
    flush();
    return out;
}

class Levels {
    init() {
        this.barMs = null;          // timestamp of the bar being processed
        this.barDur = null;         // shortest gap seen between bars = the bar length (ms)

        // Asia session
        this.asiaHi = null;
        this.asiaLo = null;
        this.inAsia = false;
        this.prevInAsia = false;

        // London session
        this.lonHi = null;
        this.lonLo = null;
        this.inLon = false;
        this.prevInLon = false;

        // Opening range
        this.orbHi = null;
        this.orbLo = null;
        this.inOrb = false;
        this.prevInOrb = false;

        // Previous day
        this.dayKey = null;         // which trading day the current bar belongs to
        this.curHi = null;          // high / low of the day in progress
        this.curLo = null;
        this.curClose = null;       // close of the latest bar in the day in progress
        this.pdHi = null;           // high / low / close of the last completed day
        this.pdLo = null;
        this.pdClose = null;
        this.pdPlotting = false;
        this.prevPdPlotting = false;
        // Current session (running high / low)
        this.sessKey = null;        // which futures session the current bar belongs to
        this.sessHi = null;
        this.sessLo = null;
        this.sessFirstMs = null;    // timestamp of the session's first bar

        // Weeks (Sunday 18:00 to Friday 17:00)
        this.wkKey = null;          // which trading week the current bar belongs to
        this.wkOpen = null;         // current week so far
        this.wkHi = null;
        this.wkLo = null;
        this.wkClose = null;
        this.pwOpen = null;         // previous (completed) week
        this.pwHi = null;
        this.pwLo = null;
        this.pwClose = null;

        this.nyPlotting = false;    // overnight NY session lines showing?
        this.prevNyPlotting = false;
    }

    map(d) {
        const props = this.props;
        const sessionEnd = hm(props.sessionEndHour, props.sessionEndMinute, 17, 0);
        const asiaStart = hm(props.asiaStartHour, props.asiaStartMinute, 18, 0);
        const asiaEnd = hm(props.asiaEndHour, props.asiaEndMinute, 3, 0);
        const lonStart = hm(props.londonStartHour, props.londonStartMinute, 3, 0);
        const lonEnd = hm(props.londonEndHour, props.londonEndMinute, 8, 0);
        const orbStart = hm(props.orbStartHour, props.orbStartMinute, 9, 30);
        const orbEnd = orbStart + num(props.orbMinutes, 15);
        const dayStart = hm(props.prevDayStartHour, props.prevDayStartMinute, 9, 30);
        const dayEnd = hm(props.prevDayEndHour, props.prevDayEndMinute, 16, 0);
        const pdPlotStart = hm(props.prevDayPlotHour, props.prevDayPlotMinute, 9, 30);

        const raw = typeof d.timestamp === "function" ? d.timestamp() : d.timestamp;
        const ms = new Date(raw).getTime();
        const local = nyLocalMs(ms);
        const t = mod1440(Math.floor(local / 60000));
        const idx = d.index();
        const high = d.high();
        const low = d.low();

        const inAsia = inWindow(t, asiaStart, asiaEnd);
        const inLon = inWindow(t, lonStart, lonEnd);
        const inOrb = inWindow(t, orbStart, orbEnd);

        // The live bar is recalculated on every tick, so only roll the
        // "previous bar" state forward when a new bar starts.
        if (ms !== this.barMs) {
            if (this.barMs !== null) {
                const gap = ms - this.barMs;
                if (gap > 0 && (this.barDur === null || gap < this.barDur)) this.barDur = gap;
            }
            this.prevInAsia = this.inAsia;
            this.prevInLon = this.inLon;
            this.prevInOrb = this.inOrb;
            this.prevPdPlotting = this.pdPlotting;
            this.prevNyPlotting = this.nyPlotting;
            this.barMs = ms;
        }
        this.inAsia = inAsia;
        this.inLon = inLon;
        this.inOrb = inOrb;

        // graphics is always returned, empty unless labels are due, so that a bar
        // which drew labels earlier has them explicitly cleared
        const out = { graphics: { items: [] } };
        const items = out.graphics.items;
        const labels = []; // placed at the end of the bar, see layoutLabels
        // On charts with long bars (default: 1 hour and larger) the short-term
        // sets - Asia, London, opening range, session high/low - are left out.
        const hideAt = num(props.intradayMaxMinutes, 60);
        const intraday = !(hideAt > 0 && this.barDur !== null && this.barDur >= hideAt * 60000);
        // extend every level from the newest bar to the right edge?
        const extend = props.extendRight !== false && liveBarOpen(props, d, ms, this.barDur);

        // ---------------- Asia High/Low ----------------
        let asiaActive = false;
        if (inAsia) {
            if (!this.prevInAsia || this.asiaHi === null) {
                // first bar of a new Asia session
                this.asiaHi = high;
                this.asiaLo = low;
            } else {
                this.asiaHi = Math.max(this.asiaHi, high);
                this.asiaLo = Math.min(this.asiaLo, low);
            }
        } else if (this.asiaHi !== null && inWindow(t, asiaEnd, sessionEnd)) {
            asiaActive = true;
        } else {
            // session has ended: forget the levels until the next Asia session completes
            this.asiaHi = null;
            this.asiaLo = null;
        }
        if (intraday && asiaActive && props.showAsia !== false) {
            out.asiaHigh = this.asiaHi;
            out.asiaLow = this.asiaLo;
            if (extend) {
                items.push(rayItem(props, "asiaHighRay", idx, this.asiaHi, props.asiaLabelColor, "yellow", true));
                items.push(rayItem(props, "asiaLowRay", idx, this.asiaLo, props.asiaLabelColor, "yellow", true));
            }
            const off = labelOffset(props, d, ms, this.barDur, this.prevInAsia);
            if (off !== null) {
                labels.push(labelItem(props, props.asiaLabelColor, "asiaHighLbl", "Asia High", idx, this.asiaHi, "-", off, "yellow"));
                labels.push(labelItem(props, props.asiaLabelColor, "asiaLowLbl", "Asia Low", idx, this.asiaLo, "+", off, "yellow"));
            }
        }

        // ---------------- London High/Low ----------------
        let lonActive = false;
        if (inLon) {
            if (!this.prevInLon || this.lonHi === null) {
                // first bar of a new London session
                this.lonHi = high;
                this.lonLo = low;
            } else {
                this.lonHi = Math.max(this.lonHi, high);
                this.lonLo = Math.min(this.lonLo, low);
            }
        } else if (this.lonHi !== null && inWindow(t, lonEnd, sessionEnd)) {
            lonActive = true;
        } else {
            // session has ended: forget the levels until the next London session completes
            this.lonHi = null;
            this.lonLo = null;
        }
        if (intraday && lonActive && props.showLondon !== false) {
            out.londonHigh = this.lonHi;
            out.londonLow = this.lonLo;
            if (extend) {
                items.push(rayItem(props, "lonHighRay", idx, this.lonHi, props.londonLabelColor, "#4fc3f7", true));
                items.push(rayItem(props, "lonLowRay", idx, this.lonLo, props.londonLabelColor, "#4fc3f7", true));
            }
            const off = labelOffset(props, d, ms, this.barDur, this.prevInLon);
            if (off !== null) {
                labels.push(labelItem(props, props.londonLabelColor, "lonHighLbl", "London High", idx, this.lonHi, "-", off, "#4fc3f7"));
                labels.push(labelItem(props, props.londonLabelColor, "lonLowLbl", "London Low", idx, this.lonLo, "+", off, "#4fc3f7"));
            }
        }

        // ---------------- Opening range ----------------
        let orbActive = false;
        if (inOrb) {
            if (!this.prevInOrb || this.orbHi === null) {
                // first bar of a new opening range
                this.orbHi = high;
                this.orbLo = low;
            } else {
                this.orbHi = Math.max(this.orbHi, high);
                this.orbLo = Math.min(this.orbLo, low);
            }
        } else {
            // First bar after the range: check the chart's bars actually fit the range.
            // On a timeframe that is too large (e.g. 30m) the last range bar runs past
            // the range end, so the high/low would be wrong. In that case show nothing.
            if (this.prevInOrb && this.orbHi !== null && mod1440(t - orbEnd) > 2) {
                this.orbHi = null;
                this.orbLo = null;
            }
            if (this.orbHi !== null && inWindow(t, orbEnd, sessionEnd)) {
                orbActive = true;
            } else {
                this.orbHi = null;
                this.orbLo = null;
            }
        }
        if (intraday && orbActive && props.showORB !== false) {
            const mid = (this.orbHi + this.orbLo) / 2;
            out.orbHigh = this.orbHi;
            out.orbMid = mid;
            out.orbLow = this.orbLo;
            if (extend) {
                items.push(rayItem(props, "orbHighRay", idx, this.orbHi, props.orbLabelColor, "white", false));
                items.push(rayItem(props, "orbMidRay", idx, mid, props.orbLabelColor, "white", true));
                items.push(rayItem(props, "orbLowRay", idx, this.orbLo, props.orbLabelColor, "white", false));
            }
            const off = labelOffset(props, d, ms, this.barDur, this.prevInOrb);
            if (off !== null) {
                labels.push(labelItem(props, props.orbLabelColor, "orbHighLbl", "ORB High", idx, this.orbHi, "-", off, "white"));
                labels.push(labelItem(props, props.orbLabelColor, "orbMidLbl", "ORB Mid", idx, mid, "-", off, "white"));
                labels.push(labelItem(props, props.orbLabelColor, "orbLowLbl", "ORB Low", idx, this.orbLo, "+", off, "white"));
            }
        }

        // ---------------- Previous day High/Low ----------------
        // Trading-day number: changes each time the clock passes the day start
        const key = Math.floor((local - dayStart * 60000) / DAY_MS);
        if (key !== this.dayKey) {
            if (this.curHi !== null) {
                // the day that just finished becomes the "previous day"
                this.pdHi = this.curHi;
                this.pdLo = this.curLo;
                this.pdClose = this.curClose;
            }
            this.curHi = null;
            this.curLo = null;
            this.curClose = null;
            this.dayKey = key;
        }
        if (inWindow(t, dayStart, dayEnd) || mod1440(dayStart) === mod1440(dayEnd)) {
            // add this bar to the day in progress
            this.curHi = this.curHi === null ? high : Math.max(this.curHi, high);
            this.curLo = this.curLo === null ? low : Math.min(this.curLo, low);
            // the last bar of the session leaves its close here
            this.curClose = typeof d.close === "function" ? d.close() : this.curClose;
        }
        const pdPlotting = this.pdHi !== null && inWindow(t, pdPlotStart, sessionEnd);
        this.pdPlotting = pdPlotting;
        if (pdPlotting && props.showPrevDay !== false) {
            out.pdh = this.pdHi;
            out.pdl = this.pdLo;
            if (extend) {
                items.push(rayItem(props, "pdhRay", idx, this.pdHi, props.prevDayLabelColor, "#ffa726", false));
                items.push(rayItem(props, "pdlRay", idx, this.pdLo, props.prevDayLabelColor, "#ffa726", false));
            }
            const off = labelOffset(props, d, ms, this.barDur, !this.prevPdPlotting);
            if (off !== null) {
                labels.push(labelItem(props, props.prevDayLabelColor, "pdhLbl", "Previous Day High", idx, this.pdHi, "-", off, "#ffa726"));
                labels.push(labelItem(props, props.prevDayLabelColor, "pdlLbl", "Previous Day Low", idx, this.pdLo, "+", off, "#ffa726"));
            }
        }
        if (pdPlotting && props.showPDC !== false && this.pdClose !== null && this.pdClose !== undefined) {
            out.pdc = this.pdClose;
            if (extend) items.push(rayItem(props, "pdcRay", idx, this.pdClose, props.prevDayLabelColor, "#ffa726", true));
            const off = labelOffset(props, d, ms, this.barDur, !this.prevPdPlotting);
            if (off !== null) {
                labels.push(labelItem(props, props.prevDayLabelColor, "pdcLbl", "Previous Day Close", idx, this.pdClose, "-", off, "#ffa726"));
            }
        }

        // ---------------- NY session High/Low (overnight) ----------------
        // After the cash session ends, "the day in progress" is the session that
        // just finished. Over a weekend there is no session in progress, so the
        // last completed one is used.
        const nyPlotStart = hm(props.nySessionPlotHour, props.nySessionPlotMinute, 18, 0);
        const nyHi = this.curHi !== null ? this.curHi : this.pdHi;
        const nyLo = this.curHi !== null ? this.curLo : this.pdLo;
        const nyClose = this.curHi !== null ? this.curClose : this.pdClose;
        const nyPlotting = nyHi !== null && inWindow(t, nyPlotStart, pdPlotStart) && !inWindow(t, dayStart, dayEnd);
        this.nyPlotting = nyPlotting;
        if (nyPlotting && props.showNYSession !== false) {
            out.nyHigh = nyHi;
            out.nyLow = nyLo;
            if (extend) {
                items.push(rayItem(props, "nyHighRay", idx, nyHi, props.nySessionLabelColor, "#bdbdbd", true));
                items.push(rayItem(props, "nyLowRay", idx, nyLo, props.nySessionLabelColor, "#bdbdbd", true));
            }
            const off = labelOffset(props, d, ms, this.barDur, !this.prevNyPlotting);
            if (off !== null) {
                labels.push(labelItem(props, props.nySessionLabelColor, "nyHighLbl", "NY High", idx, nyHi, "-", off, "#bdbdbd"));
                labels.push(labelItem(props, props.nySessionLabelColor, "nyLowLbl", "NY Low", idx, nyLo, "+", off, "#bdbdbd"));
            }
        }
        if (nyPlotting && props.showNYClose !== false && nyClose !== null && nyClose !== undefined) {
            out.nyClose = nyClose;
            if (extend) items.push(rayItem(props, "nyCloseRay", idx, nyClose, props.nySessionLabelColor, "#bdbdbd", false));
            const off = labelOffset(props, d, ms, this.barDur, !this.prevNyPlotting);
            if (off !== null) {
                labels.push(labelItem(props, props.nySessionLabelColor, "nyCloseLbl", "NY Close", idx, nyClose, "-", off, "#bdbdbd"));
            }
        }

        // ---------------- Session High/Low (running) ----------------
        // Session number: changes each time the clock passes the session start
        const sessStart = hm(props.sessionStartHour, props.sessionStartMinute, 18, 0);
        const sessKey = Math.floor((local - sessStart * 60000) / DAY_MS);
        if (sessKey !== this.sessKey) {
            this.sessKey = sessKey;
            this.sessHi = null;
            this.sessLo = null;
            this.sessFirstMs = ms;
        }
        this.sessHi = this.sessHi === null ? high : Math.max(this.sessHi, high);
        this.sessLo = this.sessLo === null ? low : Math.min(this.sessLo, low);
        if (intraday && props.showSession !== false) {
            if (props.sessionFlat !== false) {
                // one flat line across the chart at the current value, drawn on the newest bar
                if (liveBarOpen(props, d, ms, this.barDur)) {
                    const flat = (key, price) => ({
                        tag: "LineSegments",
                        key: key,
                        lines: [{
                            tag: "Line",
                            a: { x: du(idx - 1), y: du(price) },
                            b: { x: du(idx), y: du(price) },
                            infiniteStart: true,
                            infiniteEnd: true
                        }],
                        lineStyle: {
                            lineWidth: 1,
                            color: props.sessionLabelColor || "#ce93d8",
                            opacity: num(props.opacity, 10),
                            lineStyle: 1
                        }
                    });
                    items.push(flat("sessHighLine", this.sessHi));
                    items.push(flat("sessLowLine", this.sessLo));
                }
            } else {
                // stepped lines: each bar keeps the high/low made up to that bar
                out.sessionHigh = this.sessHi;
                out.sessionLow = this.sessLo;
                if (extend) {
                    items.push(rayItem(props, "sessHighRay", idx, this.sessHi, props.sessionLabelColor, "#ce93d8", false));
                    items.push(rayItem(props, "sessLowRay", idx, this.sessLo, props.sessionLabelColor, "#ce93d8", false));
                }
            }
            const off = labelOffset(props, d, ms, this.barDur, ms === this.sessFirstMs);
            if (off !== null) {
                labels.push(labelItem(props, props.sessionLabelColor, "sessHighLbl", "Session High", idx, this.sessHi, "-", off, "#ce93d8"));
                labels.push(labelItem(props, props.sessionLabelColor, "sessLowLbl", "Session Low", idx, this.sessLo, "+", off, "#ce93d8"));
            }
        }

        // ---------------- Weekly levels ----------------
        // Week number: changes each Sunday at the session start (1970-01-04 was a Sunday)
        const wkKey = Math.floor((local - 3 * DAY_MS - sessStart * 60000) / (7 * DAY_MS));
        if (wkKey !== this.wkKey) {
            if (this.wkOpen !== null) {
                // the week that just finished becomes the "previous week"
                this.pwOpen = this.wkOpen;
                this.pwHi = this.wkHi;
                this.pwLo = this.wkLo;
                this.pwClose = this.wkClose;
            }
            this.wkKey = wkKey;
            this.wkOpen = typeof d.open === "function" ? d.open() : high;
            this.wkHi = null;
            this.wkLo = null;
        }
        this.wkHi = this.wkHi === null ? high : Math.max(this.wkHi, high);
        this.wkLo = this.wkLo === null ? low : Math.min(this.wkLo, low);
        if (typeof d.close === "function") this.wkClose = d.close();

        // Weekly levels need whole weeks of history, so they only show on charts
        // whose bars are at least weeklyMinMinutes long (default: 1 hour).
        const weeklyFlat = props.weeklyFlat !== false; // lines run the full width of the chart
        const bigEnough = this.barDur !== null && this.barDur >= num(props.weeklyMinMinutes, 60) * 60000;
        if (bigEnough && props.showPrevWeek !== false && this.pwOpen !== null) {
            const pwColor = props.prevWeekLabelColor;
            if (weeklyFlat) {
                // one flat line each, edge to edge, drawn on the newest bar
                if (liveBarOpen(props, d, ms, this.barDur)) {
                    items.push(flatItem(props, "pwOpenLine", idx, this.pwOpen, pwColor, "#80cbc4", true));
                    items.push(flatItem(props, "pwHighLine", idx, this.pwHi, pwColor, "#80cbc4", false));
                    items.push(flatItem(props, "pwLowLine", idx, this.pwLo, pwColor, "#80cbc4", false));
                    items.push(flatItem(props, "pwCloseLine", idx, this.pwClose, pwColor, "#80cbc4", true));
                }
            } else {
                out.pwOpen = this.pwOpen;
                out.pwHigh = this.pwHi;
                out.pwLow = this.pwLo;
                out.pwClose = this.pwClose;
            }
            if (!weeklyFlat && extend) {
                items.push(rayItem(props, "pwOpenRay", idx, this.pwOpen, pwColor, "#80cbc4", true));
                items.push(rayItem(props, "pwHighRay", idx, this.pwHi, pwColor, "#80cbc4", false));
                items.push(rayItem(props, "pwLowRay", idx, this.pwLo, pwColor, "#80cbc4", false));
                items.push(rayItem(props, "pwCloseRay", idx, this.pwClose, pwColor, "#80cbc4", true));
            }
            const off = labelOffset(props, d, ms, this.barDur, ms === this.sessFirstMs);
            if (off !== null) {
                labels.push(labelItem(props, pwColor, "pwOpenLbl", "Previous Week Open", idx, this.pwOpen, "-", off, "#80cbc4"));
                labels.push(labelItem(props, pwColor, "pwHighLbl", "Previous Week High", idx, this.pwHi, "-", off, "#80cbc4"));
                labels.push(labelItem(props, pwColor, "pwLowLbl", "Previous Week Low", idx, this.pwLo, "+", off, "#80cbc4"));
                labels.push(labelItem(props, pwColor, "pwCloseLbl", "Previous Week Close", idx, this.pwClose, "-", off, "#80cbc4"));
            }
        }
        if (bigEnough && props.showCurWeek !== false) {
            const wkColor = props.curWeekLabelColor;
            if (weeklyFlat) {
                if (liveBarOpen(props, d, ms, this.barDur)) {
                    items.push(flatItem(props, "wkOpenLine", idx, this.wkOpen, wkColor, "#f48fb1", true));
                }
            } else {
                out.wkOpen = this.wkOpen;
                if (extend) items.push(rayItem(props, "wkOpenRay", idx, this.wkOpen, wkColor, "#f48fb1", true));
            }
            if (weeklyFlat || props.sessionFlat !== false) {
                // running high / low as one flat line each, like the session lines
                if (liveBarOpen(props, d, ms, this.barDur)) {
                    items.push(flatItem(props, "wkHighLine", idx, this.wkHi, wkColor, "#f48fb1"));
                    items.push(flatItem(props, "wkLowLine", idx, this.wkLo, wkColor, "#f48fb1"));
                }
            } else {
                out.wkHigh = this.wkHi;
                out.wkLow = this.wkLo;
                if (extend) {
                    items.push(rayItem(props, "wkHighRay", idx, this.wkHi, wkColor, "#f48fb1", false));
                    items.push(rayItem(props, "wkLowRay", idx, this.wkLo, wkColor, "#f48fb1", false));
                }
            }
            const off = labelOffset(props, d, ms, this.barDur, ms === this.sessFirstMs);
            if (off !== null) {
                labels.push(labelItem(props, wkColor, "wkOpenLbl", "Week Open", idx, this.wkOpen, "-", off, "#f48fb1"));
                labels.push(labelItem(props, wkColor, "wkHighLbl", "Week High", idx, this.wkHi, "-", off, "#f48fb1"));
                labels.push(labelItem(props, wkColor, "wkLowLbl", "Week Low", idx, this.wkLo, "+", off, "#f48fb1"));
            }
        }

        // Place the labels. Prices closer together than a label is tall would
        // overlap, so those go side by side. "Close" is judged against the
        // session's range, as a stand-in for how far the chart is zoomed out.
        if (labels.length) {
            const range = this.sessHi !== null ? this.sessHi - this.sessLo : 0;
            const closeBy = Math.max(num(props.labelClusterPoints, 2), range * num(props.labelClusterPercent, 1.2) / 100);
            for (const item of layoutLabels(labels, closeBy)) items.push(item);
        }

        // Only the current session? Then bars from earlier sessions output nothing.
        // A bar's session is "current" until the next session's start time has
        // passed on the clock (Friday's session stays current over the weekend).
        if (props.currentSessionOnly !== false) {
            const startLocal = sessKey * DAY_MS + sessStart * 60000;
            const dow = new Date(startLocal).getUTCDay();   // day the session opened, New York
            const daysToNext = dow === 4 ? 3 : dow === 5 ? 2 : 1; // Thu-evening session -> Sunday evening
            if (nyLocalMs(Date.now()) >= startLocal + daysToNext * DAY_MS) {
                return { graphics: { items: [] } };
            }
        }

        // Optional: push the single opacity setting onto every line as well,
        // overriding the per-line sliders in Line Styles.
        if (props.opacityControlsLines === true) {
            let o = Number(props.opacity);
            if (!isFinite(o)) o = 10;
            const style = {};
            for (const name of ["asiaHigh", "asiaLow", "londonHigh", "londonLow", "orbHigh", "orbMid", "orbLow", "pdh", "pdl", "pdc", "nyHigh", "nyLow", "nyClose", "sessionHigh", "sessionLow",
                "pwOpen", "pwHigh", "pwLow", "pwClose", "wkOpen", "wkHigh", "wkLow"]) {
                if (out[name] !== undefined) style[name] = { opacity: o };
            }
            out.style = style;
        }

        return out;
    }
}

// Default looks, all at 10% opacity
const ASIA_STYLE = { color: "yellow", lineWidth: 1, lineStyle: 3, opacity: 10 };    // dashed yellow
const LONDON_STYLE = { color: "#4fc3f7", lineWidth: 1, lineStyle: 3, opacity: 10 }; // dashed light blue
const ORB_EDGE_STYLE = { color: "white", lineWidth: 1, lineStyle: 1, opacity: 10 }; // solid white
const ORB_MID_STYLE = { color: "white", lineWidth: 1, lineStyle: 3, opacity: 10 };  // dashed white
const PD_STYLE = { color: "#ffa726", lineWidth: 1, lineStyle: 1, opacity: 10 };     // solid orange

const PD_CLOSE_STYLE = { color: "#ffa726", lineWidth: 1, lineStyle: 3, opacity: 10 }; // dashed orange
const NY_STYLE = { color: "#bdbdbd", lineWidth: 1, lineStyle: 3, opacity: 10 };     // dashed light grey

const NY_CLOSE_STYLE = { color: "#bdbdbd", lineWidth: 1, lineStyle: 1, opacity: 10 }; // solid light grey

const SESSION_STYLE = { color: "#ce93d8", lineWidth: 1, lineStyle: 1, opacity: 10 }; // solid light purple

const PW_EDGE_STYLE = { color: "#80cbc4", lineWidth: 1, lineStyle: 1, opacity: 10 }; // solid teal
const PW_OC_STYLE = { color: "#80cbc4", lineWidth: 1, lineStyle: 3, opacity: 10 };   // dashed teal
const WK_STYLE = { color: "#f48fb1", lineWidth: 1, lineStyle: 1, opacity: 10 };      // solid pink
const WK_OPEN_STYLE = { color: "#f48fb1", lineWidth: 1, lineStyle: 3, opacity: 10 }; // dashed pink

const STYLES = {
    asiaHigh: predef.styles.plot(ASIA_STYLE),
    asiaLow: predef.styles.plot(ASIA_STYLE),
    londonHigh: predef.styles.plot(LONDON_STYLE),
    londonLow: predef.styles.plot(LONDON_STYLE),
    orbHigh: predef.styles.plot(ORB_EDGE_STYLE),
    orbMid: predef.styles.plot(ORB_MID_STYLE),
    orbLow: predef.styles.plot(ORB_EDGE_STYLE),
    pdh: predef.styles.plot(PD_STYLE),
    pdl: predef.styles.plot(PD_STYLE),
    pdc: predef.styles.plot(PD_CLOSE_STYLE),
    nyHigh: predef.styles.plot(NY_STYLE),
    nyLow: predef.styles.plot(NY_STYLE),
    nyClose: predef.styles.plot(NY_CLOSE_STYLE),
    sessionHigh: predef.styles.plot(SESSION_STYLE),
    sessionLow: predef.styles.plot(SESSION_STYLE),
    pwOpen: predef.styles.plot(PW_OC_STYLE),
    pwHigh: predef.styles.plot(PW_EDGE_STYLE),
    pwLow: predef.styles.plot(PW_EDGE_STYLE),
    pwClose: predef.styles.plot(PW_OC_STYLE),
    wkOpen: predef.styles.plot(WK_OPEN_STYLE),
    wkHigh: predef.styles.plot(WK_STYLE),
    wkLow: predef.styles.plot(WK_STYLE)
};

module.exports = {
    name: "levels",
    description: "Levels",
    calculator: Levels,
    params: {
        // which levels to show
        showAsia: predef.paramSpecs.bool(true),
        showLondon: predef.paramSpecs.bool(true),
        showORB: predef.paramSpecs.bool(true),
        showPrevDay: predef.paramSpecs.bool(true),
        showPDC: predef.paramSpecs.bool(true),
        showNYSession: predef.paramSpecs.bool(true),
        showNYClose: predef.paramSpecs.bool(true),
        showSession: predef.paramSpecs.bool(true),
        sessionFlat: predef.paramSpecs.bool(true),
        showPrevWeek: predef.paramSpecs.bool(true),
        showCurWeek: predef.paramSpecs.bool(true),
        // weekly lines run the full width of the chart, left and right
        weeklyFlat: predef.paramSpecs.bool(true),
        // Asia, London, opening range and session high/low are hidden when the
        // chart's bars are this long or longer (0 = never hide them)
        intradayMaxMinutes: predef.paramSpecs.number(60, 5, 0),
        // weekly levels only show when the chart's bars are at least this long
        weeklyMinMinutes: predef.paramSpecs.number(60, 5, 1),
        // labelOpacity: how bright the label text is.
        // opacity: the flat session lines (and, with opacityControlsLines ticked, every line)
        labelOpacity: predef.paramSpecs.number(20, 5, 5),
        opacity: predef.paramSpecs.number(10, 5, 5),
        opacityControlsLines: predef.paramSpecs.bool(false),
        // draw levels and labels for the current session only (earlier days stay clean)
        currentSessionOnly: predef.paramSpecs.bool(true),
        // run every level from the newest bar to the right edge of the chart
        extendRight: predef.paramSpecs.bool(true),
        // labels
        showLabels: predef.paramSpecs.bool(true),
        labelAtRight: predef.paramSpecs.bool(true),
        labelCentered: predef.paramSpecs.bool(true),
        // labels closer in price than this share a row: the larger of a fixed
        // number of points and a percentage of the session's range
        labelClusterPoints: predef.paramSpecs.number(2, 1, 0),
        labelClusterPercent: predef.paramSpecs.number(1.2, 0.1, 0),
        labelOffset: predef.paramSpecs.number(20, 5, 0),
        labelHideSeconds: predef.paramSpecs.number(1, 0.5, 0.5),
        labelSize: predef.paramSpecs.number(11, 1, 6),
        asiaLabelColor: predef.paramSpecs.color("yellow"),
        londonLabelColor: predef.paramSpecs.color("#4fc3f7"),
        orbLabelColor: predef.paramSpecs.color("white"),
        prevDayLabelColor: predef.paramSpecs.color("#ffa726"),
        nySessionLabelColor: predef.paramSpecs.color("#bdbdbd"),
        sessionLabelColor: predef.paramSpecs.color("#ce93d8"),
        prevWeekLabelColor: predef.paramSpecs.color("#80cbc4"),
        curWeekLabelColor: predef.paramSpecs.color("#f48fb1"),
        // session times (New York)
        asiaStartHour: predef.paramSpecs.number(18, 1, 0),
        asiaStartMinute: predef.paramSpecs.number(0, 1, 0),
        asiaEndHour: predef.paramSpecs.number(3, 1, 0),
        asiaEndMinute: predef.paramSpecs.number(0, 1, 0),
        londonStartHour: predef.paramSpecs.number(3, 1, 0),
        londonStartMinute: predef.paramSpecs.number(0, 1, 0),
        londonEndHour: predef.paramSpecs.number(8, 1, 0),
        londonEndMinute: predef.paramSpecs.number(0, 1, 0),
        orbStartHour: predef.paramSpecs.number(9, 1, 0),
        orbStartMinute: predef.paramSpecs.number(30, 1, 0),
        orbMinutes: predef.paramSpecs.number(15, 1, 1),
        prevDayStartHour: predef.paramSpecs.number(9, 1, 0),
        prevDayStartMinute: predef.paramSpecs.number(30, 1, 0),
        prevDayEndHour: predef.paramSpecs.number(16, 1, 0),
        prevDayEndMinute: predef.paramSpecs.number(0, 1, 0),
        prevDayPlotHour: predef.paramSpecs.number(9, 1, 0),
        prevDayPlotMinute: predef.paramSpecs.number(30, 1, 0),
        nySessionPlotHour: predef.paramSpecs.number(18, 1, 0),
        nySessionPlotMinute: predef.paramSpecs.number(0, 1, 0),
        sessionStartHour: predef.paramSpecs.number(18, 1, 0),
        sessionStartMinute: predef.paramSpecs.number(0, 1, 0),
        sessionEndHour: predef.paramSpecs.number(17, 1, 0),
        sessionEndMinute: predef.paramSpecs.number(0, 1, 0)
    },
    plots: {
        asiaHigh: { title: "Asia High" },
        asiaLow: { title: "Asia Low" },
        londonHigh: { title: "London High" },
        londonLow: { title: "London Low" },
        orbHigh: { title: "ORB High" },
        orbMid: { title: "ORB Mid" },
        orbLow: { title: "ORB Low" },
        pdh: { title: "Prev Day High" },
        pdl: { title: "Prev Day Low" },
        pdc: { title: "Prev Day Close" },
        nyHigh: { title: "NY High (overnight)" },
        nyLow: { title: "NY Low (overnight)" },
        nyClose: { title: "NY Close (overnight)" },
        sessionHigh: { title: "Session High" },
        sessionLow: { title: "Session Low" },
        pwOpen: { title: "Prev Week Open" },
        pwHigh: { title: "Prev Week High" },
        pwLow: { title: "Prev Week Low" },
        pwClose: { title: "Prev Week Close" },
        wkOpen: { title: "Week Open" },
        wkHigh: { title: "Week High" },
        wkLow: { title: "Week Low" }
    },
    inputType: "bars",
    tags: ["Custom"],
    schemeStyles: {
        dark: STYLES,
        light: STYLES
    }
};
