// S/R Zones for Tradovate: major support and resistance areas
//
// Draws a few shaded bands where price has turned more than once: at most
// three above price (resistance, red) and three below (support, green). They
// mark places to watch, not trades: nothing here says price will turn there.
//
// How a zone is found
// - The chart's bars are grouped into hourly candles behind the scenes (New
//   York clock hours), so the same zones show on 1, 5 and 15 minute charts.
//   On 30 minute and 1 hour charts the candles are 4 hours long (from 18:00
//   New York), and nothing is drawn on charts larger than 1 hour.
// - Swing: an hourly high at least as high as the 4 hours before it and
//   higher than the 4 hours after it (lows the other way round). A swing is
//   only known 4 hours after it happened (pivotStrength; one less on 4-hour
//   candles).
// - Each swing starts a band from its price back into the move: a quarter of
//   the average hourly range deep (widthATR x 20-candle average range), kept
//   between 0.045% and 0.17% of price, roughly 10-40 points on MNQ and $2-7
//   on MGC. widthPoints sets a fixed depth instead (0 = automatic).
// - A later swing (high or low) within half a band of a zone joins it, as
//   long as the zone stays at most two bands deep. Otherwise it starts a zone
//   of its own.
// - Touch: price comes back into a zone after at least 2 hourly candles away
//   from it, and leaves on the side it came from.
//
// Which zones are "major"
// - Score: 2 per swing, 1 per touch, and 2 more when a swing was the highest
//   high (or lowest low) of the last 5 sessions. Each point fades by half
//   every 10 sessions (halfLifeSessions), and the score halves each time the
//   zone breaks (a cancelled break gives it back).
// - A zone is shown once it has 2 swings or touches (or a 5-session high or
//   low) and is within two average session ranges of price. The best
//   maxPerSide (3) resistance zones and support zones are drawn; a zone
//   overlapping a better one is skipped. Resistance or support here goes by
//   closes, so the zones shown only change when a 15-minute or hourly candle
//   closes, not with every tick.
//
// Breaks and flips
// - Broken: a 15-minute candle closes beyond the far side of the zone (on 30
//   minute and 1 hour charts, the chart's own candle). The zone flips at
//   once: broken resistance becomes support and the other way round, its
//   score halves and its count starts again.
// - Failed break: for the next hour (four 15-minute candles; two on a 30
//   minute chart, one on a 1 hour chart) the break is provisional. If one of
//   those candles closes back at or inside the edge it broke, the break is
//   cancelled and the zone is as it was: same side, score and count, plus any
//   holds since. Otherwise the break stands.
// - A zone can flip any number of times. Each break halves its score, so a
//   zone that keeps breaking fades out; a zone is removed when its score
//   drops below 1. Untick showFlipped to hide zones that have broken.
// - Red is resistance, green support. A zone only changes from one to the
//   other on a 15-minute close through it; while price is inside the zone,
//   or past it without that close, it turns grey and keeps its letter.
//
// Labels read "R 4x": resistance that has held 4 times (swings and touches).
// The count starts again when a zone flips: a zone that has just flipped
// reads plain "S" until price comes back to it and turns, then "S 1x". The
// turns from before the flip still count toward how highly the zone ranks.
// Labels sit just right of the newest bar (labelOffset). With fewer than 5
// sessions of history on the chart, fewer zones can form and a "short
// history" note shows near the top of the chart.
//
// Fill: with fillByScore on (the default), each zone's fill opacity is its
// score, rounded (a score of 7.4 fills at 7%), so better-defended zones look
// more solid and weak ones fainter. Off: every zone uses fillOpacity.
//
// showDetails adds each zone's numbers to its label, for comparing with the
// TradingView version: "R 1x | 26870.25-26905.00 | broke 1 | 5 turns | score
// 2.40" (bottom-top, times broken, swings and touches in total, score). The
// number of sessions loaded then shows near the top of the chart.
//
// Zones depend on how much history the chart has loaded, so two charts with
// different history can show different zones. Load about 3 weeks: at least
// 5,000 bars on a 5-minute chart (2,000 is about a week), 2,000 on a
// 15-minute chart.
//
// All times are New York (Eastern) time, whatever timezone the computer or
// chart is set to.
//
// Revisit later (from the trader's review of the break rules, 2026-12-09)
// - Not done: a margin. Counting a break only when the close is some
//   distance past the edge would delay every real break, adds a second
//   untuned constant, and would not catch a spike that closes well past the
//   edge. If the flicker below gets annoying, add: a close beyond the far
//   edge by 0.25 of the zone's depth, as a fixed constant.
// - Known cost: price sitting on a zone's edge can break and cancel every 15
//   minutes, switching the label (say between "S" and "R 2x") with no score
//   penalty. Accepted for a watch-list aid; the margin above is the fix.
// - What a study on the Crossfire bar cache could settle: the share of
//   15-minute breaks that reverse within 30, 60 or 120 minutes, at margins of
//   0, 0.25 and 0.5 zone depth (sets the failed-break window and whether a
//   margin is needed); and whether zones broken twice turn price less often
//   than zones broken once at the same score (repeated flips versus
//   removing a zone on its second break).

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

const MINUTE_MS = 60000;
const HOUR_MS = 3600000;
const DAY_MS = 86400000;
const SESSION_OPEN_MS = 18 * HOUR_MS;   // the futures session opens at 18:00 New York
const BREAK_MS = 15 * MINUTE_MS;        // candles whose closes decide breaks
const CONFIRM_MS = HOUR_MS;             // a break is provisional for the break candles closing this long after it
const ATR_LENGTH = 20;                  // hourly candles in the average range
const MIN_WIDTH_PCT = 0.045;            // automatic band depth limits, % of price
const MAX_WIDTH_PCT = 0.17;
const JOIN_BANDS = 0.5;                 // a swing this close to a zone (in bands) joins it...
const MAX_DEPTH_BANDS = 2;              // ...if the zone stays at most this deep
const CLEAR_CANDLES = 2;                // candles away from a zone before a return can be a touch
const SWING_POINTS = 2;
const TOUCH_POINTS = 1;
const EXTREME_POINTS = 2;               // bonus for a swing that is a 5-session high or low
const EXTREME_SESSIONS = 5;
const MIN_EVENTS = 2;                   // swings + touches before a zone is shown
const REACH_RANGES = 2;                 // shown only within this many average session ranges of price
const RANGE_SESSIONS = 10;              // finished sessions in the average session range
const SHORT_HISTORY_SESSIONS = 5;
const MAX_ZONES = 40;                   // zones remembered; the weakest go first
const KEEP_SESSIONS = 40;               // finished sessions remembered
const RIGHT_EDGE_PX = 5000;             // far enough right to reach the chart's edge

// a numeric setting, or its default when the saved settings don't have it yet
const num = (v, def) => (v === undefined || v === null || !isFinite(Number(v))) ? def : Number(v);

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
    if (!isFinite(k)) k = 70;
    k = Math.max(0, Math.min(100, k)) / 100;
    const ch = (v) => ("0" + Math.round(Math.max(0, Math.min(255, v)) * k).toString(16)).slice(-2);
    return "#" + ch(rgb[0]) + ch(rgb[1]) + ch(rgb[2]);
}

// True when this is the newest bar and it is not within a few seconds of
// closing. Anything drawn only on the newest bar has to be left out just before
// the bar closes, or the finished bar would keep its own copy.
function liveBarOpen(props, d, ms, barDur) {
    const isLast = typeof d.isLast === "function" && d.isLast();
    if (!isLast) return false;
    const now = Date.now();
    // The bar's timestamp is normally its start time; if it is ahead of the
    // clock it must be the end time instead.
    let barEnd = null;
    if (now < ms) barEnd = ms;
    else if (barDur !== null) barEnd = ms + barDur;
    let hideMs = Number(props.labelHideSeconds) * 1000;
    if (!isFinite(hideMs) || hideMs < 0) hideMs = 1000;
    return !(barEnd !== null && now >= barEnd - hideMs && now < barEnd + 5000);
}

// Length of the behind-the-scenes candles for the chart's bar length, or null
// for charts where nothing is drawn
function candleLength(barDur) {
    if (barDur === null) return null;
    if (barDur <= 15 * MINUTE_MS) return HOUR_MS;
    if (barDur <= 60 * MINUTE_MS) return 4 * HOUR_MS;
    return null;
}

// Length of the candles whose closes decide breaks: 15 minutes, or the
// chart's own bars when they are longer
const breakLength = (barDur) => barDur === null ? null : Math.max(BREAK_MS, barDur);

// which candle an instant falls in (candles are counted from an 18:00 New York start)
const candleKey = (ms, len) => Math.floor((nyLocalMs(ms) - SESSION_OPEN_MS) / len);
// which futures session (18:00 to 17:00 New York) a New York wall-clock time falls in
const sessionKey = (local) => Math.floor((local + DAY_MS - SESSION_OPEN_MS) / DAY_MS);
const overlaps = (z, c) => c.high >= z.lo && c.low <= z.hi;
const distance = (z, price) => price > z.hi ? price - z.hi : price < z.lo ? z.lo - price : 0;
const swingsAndTouches = (z) => z.events.filter((e) => e.kind !== "extreme").length;
// the label's count: times the zone held in its current role, since its last flip
const heldSinceFlip = (z) => z.events.filter((e) => e.kind !== "extreme" && e.no > z.flipNo).length;

class SRZones {
    init() {
        this.barMs = null;      // timestamp of the bar being processed
        this.barDur = null;     // shortest gap seen between bars = the bar length (ms)
        this.pend = null;       // the forming bar, added to its candle once the next bar starts
        this.reset(null, null);
    }

    // Forget every candle and zone. Also used when a candle length changes,
    // which only happens while the bar length is still being worked out.
    reset(candleMs, breakMs) {
        this.candleMs = candleMs;
        this.breakMs = breakMs;
        this.lastBar = null;    // break candle and close of the latest closed bar
        this.candle = null;     // the candle being built from closed bars
        this.candles = [];      // the latest finished candles, enough to spot a swing
        this.candleNo = 0;      // finished candles so far
        this.atr = null;        // average candle range
        this.trCount = 0;
        this.prevClose = null;
        this.sess = null;       // session in progress: { key, no, high, low }
        this.sessions = [];     // finished sessions
        this.sessionsSeen = 0;
        this.zones = [];
        this.nextId = 1;
    }

    strength() {
        const s = Math.max(1, Math.round(num(this.props.pivotStrength, 4)));
        return this.candleMs === HOUR_MS ? s : Math.max(1, s - 1);
    }

    addBar(b) {
        let c = this.candle;
        if (!c) {
            const key = candleKey(b.ms, this.candleMs);
            this.candle = { key: key, startLocal: key * this.candleMs + SESSION_OPEN_MS,
                high: b.high, low: b.low, close: b.close, highIdx: b.idx, lowIdx: b.idx };
            return;
        }
        if (b.high > c.high) { c.high = b.high; c.highIdx = b.idx; }
        if (b.low < c.low) { c.low = b.low; c.lowIdx = b.idx; }
        c.close = b.close;
    }

    finishCandle(c) {
        // average range (a plain average until there are enough candles, then Wilder's)
        const tr = this.prevClose === null ? c.high - c.low
            : Math.max(c.high - c.low, Math.abs(c.high - this.prevClose), Math.abs(c.low - this.prevClose));
        this.trCount++;
        this.atr = this.atr === null ? tr : this.atr + (tr - this.atr) / Math.min(this.trCount, ATR_LENGTH);
        this.prevClose = c.close;

        const key = sessionKey(c.startLocal);
        if (!this.sess || this.sess.key !== key) {
            if (this.sess) {
                this.sessions.push(this.sess);
                if (this.sessions.length > KEEP_SESSIONS) this.sessions.shift();
            }
            this.sessionsSeen++;
            this.sess = { key: key, no: this.sessionsSeen, high: c.high, low: c.low };
        } else {
            this.sess.high = Math.max(this.sess.high, c.high);
            this.sess.low = Math.min(this.sess.low, c.low);
        }
        c.sess = this.sess.no;
        c.no = ++this.candleNo;

        for (const z of this.zones) this.track(z, c);

        const s = this.strength();
        this.candles.push(c);
        while (this.candles.length > 2 * s + 1) this.candles.shift();
        if (this.candles.length === 2 * s + 1) {
            const p = this.candles[s];
            let isHigh = true, isLow = true;
            this.candles.forEach((q, j) => {
                if (j === s) return;
                if (j < s ? q.high > p.high : q.high >= p.high) isHigh = false;
                if (j < s ? q.low < p.low : q.low <= p.low) isLow = false;
            });
            if (isHigh) this.addSwing(p, "high");
            if (isLow) this.addSwing(p, "low");
        }

        for (const z of this.zones) z.score = this.score(z);
        // faded zones go; one with a provisional break waits until it is settled
        this.zones = this.zones.filter((z) => z.score >= 1 || z.pendLeft > 0);
        if (this.zones.length > MAX_ZONES) {
            this.zones.sort((a, b) => b.score - a.score);
            this.zones.length = MAX_ZONES;
        }
    }

    // A break candle (15 minutes) has closed. A close beyond the far side of a
    // zone breaks it: the zone flips at once, but the break stays provisional
    // for the next hour's break candles, and a close back at or inside the
    // edge it broke cancels it.
    checkBreaks(close) {
        const confirmCandles = Math.max(1, Math.round(CONFIRM_MS / this.breakMs));
        for (const z of this.zones) {
            if (z.pendLeft > 0) {
                const back = z.side === "above" ? close <= z.pendEdge : close >= z.pendEdge;
                if (back) {
                    // failed break: as it was, with any holds since
                    z.breaks--;
                    z.flipNo = z.pendPrevFlipNo;
                    z.side = z.side === "above" ? "below" : "above";
                    z.pendLeft = 0;
                    z.score = this.score(z);
                } else {
                    z.pendLeft--;   // still beyond: one candle fewer to wait
                }
            } else if (z.side === "below" ? close > z.hi : close < z.lo) {
                z.pendEdge = z.side === "below" ? z.hi : z.lo;
                z.pendPrevFlipNo = z.flipNo;
                z.pendLeft = confirmCandles;
                z.breaks++;
                z.flipNo = this.candleNo + 1;   // the hourly candle in progress
                z.side = z.side === "below" ? "above" : "below";
                z.inVisit = false;
                z.clear = 0;
                z.score = this.score(z);
            }
        }
    }

    // Follow one zone through a finished hourly candle: touches. (Breaks come
    // from the shorter break candles, which have all been checked by now.)
    track(z, c) {
        if (overlaps(z, c)) {
            if (!z.inVisit && z.clear >= CLEAR_CANDLES) {
                z.inVisit = true;
                z.visitStart = c.no;
                z.credited = false;
            }
            z.clear = 0;
            return;
        }
        // clear of the zone, on the side price came from (a candle clear on the
        // other side closed beyond the zone, so it was a break): a visit that
        // ends here is a touch
        if (z.inVisit) {
            if (!z.credited) z.events.push({ kind: "touch", pts: TOUCH_POINTS, sess: c.sess, no: c.no, start: z.visitStart, end: c.no });
            z.inVisit = false;
        }
        z.clear++;
    }

    // A swing high or low has been confirmed: join the nearest zone, or start one
    addSwing(p, kind) {
        const price = kind === "high" ? p.high : p.low;
        const extreme = this.isExtreme(p, kind, price);
        let best = null;
        for (const z of this.zones) {
            const dist = distance(z, price);
            if (dist > JOIN_BANDS * z.w) continue;
            if (Math.max(z.hi, price) - Math.min(z.lo, price) > MAX_DEPTH_BANDS * z.w) continue;
            if (!best || dist < distance(best, price)) best = z;
        }
        // "no": the candle the turn happened in, to tell turns before a flip from turns after
        const events = [{ kind: "swing", pts: SWING_POINTS, sess: p.sess, no: p.no }];
        if (extreme) events.push({ kind: "extreme", pts: EXTREME_POINTS, sess: p.sess, no: p.no });

        if (best) {
            best.lo = Math.min(best.lo, price);
            best.hi = Math.max(best.hi, price);
            // a swing made during a visit counts instead of that visit's touch
            if (best.inVisit && best.visitStart <= p.no) best.credited = true;
            best.events = best.events.filter((e) => !(e.kind === "touch" && e.start <= p.no && e.end > p.no));
            best.events.push(...events);
            if (extreme) best.extreme = true;
            return;
        }

        const props = this.props;
        let w = num(props.widthPoints, 0);
        if (!(w > 0)) {
            w = num(props.widthATR, 0.25) * this.atr;
            w = Math.max(price * MIN_WIDTH_PCT / 100, Math.min(price * MAX_WIDTH_PCT / 100, w));
        }
        const z = {
            id: this.nextId++,
            lo: kind === "high" ? price - w : price,
            hi: kind === "high" ? price : price + w,
            w: w,
            originIdx: kind === "high" ? p.highIdx : p.lowIdx,
            side: kind === "high" ? "below" : "above",  // where price is, as far as breaks go
            breaks: 0,                                  // standing breaks, a provisional one included
            flipNo: 0,                                  // candle of the last break (0 = never broken)
            pendLeft: 0,                                // break candles left before a provisional break stands
            pendEdge: null,                             // the edge a provisional break crossed
            pendPrevFlipNo: 0,                          // flipNo to restore if it is cancelled
            extreme: extreme,
            events: events,
            inVisit: false,
            visitStart: 0,
            credited: false,
            clear: 0,                                   // candles in a row clear of the zone
            score: 0
        };
        // the candles since the swing: how many of the latest stayed clear of the zone
        for (let j = this.candles.length - 1; j >= 0 && this.candles[j] !== p; j--) {
            if (overlaps(z, this.candles[j])) break;
            z.clear++;
        }
        this.zones.push(z);
    }

    // Was this swing the highest high (lowest low) of the last 5 sessions?
    isExtreme(p, kind, price) {
        const first = p.sess - (EXTREME_SESSIONS - 1);
        if (first < 1) return false;
        for (const s of this.sessions.concat([this.sess])) {
            if (s.no < first || s.no > p.sess) continue;
            if (kind === "high" ? s.high > price : s.low < price) return false;
        }
        return true;
    }

    score(z) {
        const halfLife = Math.max(1, num(this.props.halfLifeSessions, 10));
        let s = 0;
        for (const e of z.events) s += e.pts * Math.pow(0.5, (this.sess.no - e.sess) / halfLife);
        return s * Math.pow(0.5, z.breaks);
    }

    map(d) {
        const props = this.props;
        const raw = typeof d.timestamp === "function" ? d.timestamp() : d.timestamp;
        const ms = new Date(raw).getTime();
        const idx = d.index();
        const close = d.close();

        // The live bar is recalculated on every tick. Closed bars go into their
        // candle once, when the next bar starts; the forming bar is kept apart.
        if (ms !== this.barMs) {
            if (this.barMs !== null) {
                const gap = ms - this.barMs;
                if (gap > 0 && (this.barDur === null || gap < this.barDur)) this.barDur = gap;
            }
            const candleMs = candleLength(this.barDur);
            const breakMs = candleMs === null ? null : breakLength(this.barDur);
            if (candleMs !== this.candleMs || breakMs !== this.breakMs) this.reset(candleMs, breakMs);
            if (candleMs !== null) {
                if (this.pend) {
                    this.addBar(this.pend);
                    this.lastBar = { key: candleKey(this.pend.ms, breakMs), close: this.pend.close };
                }
                // The first bar of a new candle closes the one before it. Breaks
                // first: at the top of the hour both candles close together.
                if (this.lastBar && this.lastBar.key !== candleKey(ms, breakMs)) {
                    this.checkBreaks(this.lastBar.close);
                }
                if (this.candle && this.candle.key !== candleKey(ms, candleMs)) {
                    this.finishCandle(this.candle);
                    this.candle = null;
                }
            }
            this.barMs = ms;
        }
        this.pend = { ms: ms, idx: idx, high: d.high(), low: d.low(), close: close };

        // Everything is drawn on the newest bar only, so graphics is always
        // returned, empty on other bars, to clear what a bar drew earlier.
        const out = { graphics: { items: [] } };
        if (this.candleMs === null || !liveBarOpen(props, d, ms, this.barDur)) return out;
        const items = out.graphics.items;

        // Which zones to draw is decided from finished candles only (the last
        // hourly close, and each zone's side as of its last break), so the set
        // stays the same between candle closes instead of changing with every
        // tick. Only colours follow the live price.
        const ranges = this.sessions.slice(-RANGE_SESSIONS).map((s) => s.high - s.low);
        const reach = ranges.length ? REACH_RANGES * ranges.reduce((a, b) => a + b, 0) / ranges.length : Infinity;
        const maxPerSide = Math.max(0, Math.round(num(props.maxPerSide, 3)));
        const candidates = this.zones.filter((z) =>
            (swingsAndTouches(z) >= MIN_EVENTS || z.extreme) &&
            (props.showFlipped !== false || z.breaks === 0) &&
            distance(z, this.prevClose) <= reach
        ).sort((a, b) => b.score - a.score);
        const picked = [];
        let above = 0, below = 0;
        for (const z of candidates) {
            const up = z.side === "below";  // price below the zone: a resistance slot
            if (up ? above >= maxPerSide : below >= maxPerSide) continue;
            if (picked.some((q) => q.lo <= z.hi && z.lo <= q.hi)) continue;
            picked.push(z);
            if (up) above++; else below++;
        }

        let size = Number(props.labelSize);
        if (!isFinite(size) || size <= 0) size = 11;
        const offset = num(props.labelOffset, 20);
        const right = op(du(idx), "+", px(RIGHT_EDGE_PX));
        for (const z of picked) {
            // R or S changes only when a 15-minute candle closes through the zone.
            // Grey while price is in the zone, or past it without that close.
            const letter = z.side === "below" ? "R" : "S";
            const testing = letter === "R" ? close >= z.lo : close <= z.hi;
            const fallback = testing ? "#90a4ae" : letter === "R" ? "#ef5350" : "#66bb6a";
            const color = (testing ? props.inPlayColor : letter === "R" ? props.resistanceColor : props.supportColor) || fallback;
            const held = heldSinceFlip(z);
            let text = held ? letter + " " + held + "x" : letter;
            if (props.showDetails === true) {
                // plain ASCII only: label text did not show the multiplication sign
                text += " | " + z.lo.toFixed(2) + "-" + z.hi.toFixed(2) + " | broke " + z.breaks +
                    " | " + swingsAndTouches(z) + " turns | score " + z.score.toFixed(2);
            }
            items.push({
                tag: "Shapes",
                key: "zone" + z.id,
                primitives: [{
                    tag: "Polygon",
                    points: [
                        { x: du(z.originIdx), y: du(z.hi) },
                        { x: right, y: du(z.hi) },
                        { x: right, y: du(z.lo) },
                        { x: du(z.originIdx), y: du(z.lo) }
                    ]
                }],
                // percent: 2 is a visible tint on a live chart; 0.08 showed nothing.
                // By default the zone's score, rounded, so stronger zones look more solid.
                fillStyle: {
                    color: color,
                    opacity: props.fillByScore !== false ? Math.min(100, Math.max(1, Math.round(z.score))) : num(props.fillOpacity, 2)
                }
            });
            // top and bottom edges, from the first swing to the right edge of the chart
            const edge = (price) => ({
                tag: "Line",
                a: { x: du(z.originIdx), y: du(price) },
                b: { x: du(z.originIdx + 1), y: du(price) },
                infiniteStart: false,
                infiniteEnd: true
            });
            items.push({
                tag: "LineSegments",
                key: "zoneEdges" + z.id,
                lines: [edge(z.hi), edge(z.lo)],
                lineStyle: { lineWidth: 1, color: color, opacity: num(props.edgeOpacity, 5), lineStyle: 1 }
            });
            items.push({
                tag: "Text",
                key: "zoneLabel" + z.id,
                point: { x: op(du(idx), "+", px(offset)), y: du((z.lo + z.hi) / 2) },
                text: text,
                style: { fontSize: size, fontWeight: "bold", fill: dimmed(color, num(props.labelOpacity, 50), fallback) },
                textAlignment: "rightMiddle"
            });
        }

        const short = this.sessionsSeen < SHORT_HISTORY_SESSIONS;
        if (short || props.showDetails === true) {
            const n = Math.max(1, this.sessionsSeen);
            items.push({
                tag: "Text",
                key: "zoneShortHistory",
                point: { x: op(du(idx), "+", px(offset)), y: px(40) },
                text: short ? "S/R zones: short history (" + n + "d)" : "S/R zones: " + n + " sessions loaded",
                style: { fontSize: size, fill: dimmed("#bdbdbd", num(props.labelOpacity, 50), "#bdbdbd") },
                textAlignment: "rightMiddle"
            });
        }
        return out;
    }
}

module.exports = {
    name: "srZones",
    description: "S/R Zones",
    calculator: SRZones,
    params: {
        // how many zones to show above price and below price
        maxPerSide: predef.paramSpecs.number(3, 1, 1),
        // hours either side of a swing high or low (one less on 30m and 1h charts)
        pivotStrength: predef.paramSpecs.number(4, 1, 1),
        // zone depth as a share of the average hourly range...
        widthATR: predef.paramSpecs.number(0.25, 0.05, 0.05),
        // ...or a fixed depth in points (0 = automatic)
        widthPoints: predef.paramSpecs.number(0, 0.25, 0),
        // sessions for a swing or touch to count half as much
        halfLifeSessions: predef.paramSpecs.number(10, 1, 1),
        // keep showing zones that price has broken through
        showFlipped: predef.paramSpecs.bool(true),
        // add each zone's bottom-top, breaks, turns and score to its label,
        // and the number of sessions loaded near the top of the chart
        showDetails: predef.paramSpecs.bool(false),
        resistanceColor: predef.paramSpecs.color("#ef5350"),
        supportColor: predef.paramSpecs.color("#66bb6a"),
        inPlayColor: predef.paramSpecs.color("#90a4ae"),
        // fill strength = each zone's score, rounded (percent); off: fillOpacity for all
        fillByScore: predef.paramSpecs.bool(true),
        // fill and edge strength, percent
        fillOpacity: predef.paramSpecs.number(2, 1, 0),
        edgeOpacity: predef.paramSpecs.number(5, 5, 0),
        // labels
        labelOpacity: predef.paramSpecs.number(50, 5, 5),
        labelSize: predef.paramSpecs.number(11, 1, 6),
        labelOffset: predef.paramSpecs.number(20, 5, 0),
        labelHideSeconds: predef.paramSpecs.number(1, 0.5, 0.5)
    },
    inputType: "bars",
    tags: ["Custom"]
};
