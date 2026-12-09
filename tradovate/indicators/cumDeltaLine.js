// Cumulative Delta Line for Tradovate
//
// Its own panel under the chart. (Tradovate's built-in Cumulative Delta draws
// the same total as candles; this one is a plain line.) The purple line is a running total of buying
// minus selling: volume traded at the ask counts as buying, volume traded at
// the bid counts as selling.
//
//      line rising  = buyers more aggressive overall
//      line falling = sellers more aggressive overall
//
// Read its direction against price, not its level: price making a new high
// while the line doesn't is a move without much buying behind it (and the
// same in reverse for lows).
//
// The total starts again at zero when each session opens (18:00 New York);
// turn "resetEachSession" off to keep one running total across all loaded
// bars. The grey line is zero.

const predef = require("./tools/predef");
const meta = require("./tools/meta");

// day-of-month of the n-th Sunday of a month (UTC calendar)
function nthSunday(year, month, n) {
    const firstDow = new Date(Date.UTC(year, month, 1)).getUTCDay();
    return 1 + ((7 - firstDow) % 7) + (n - 1) * 7;
}

// New York wall-clock time for an instant, as milliseconds on a UTC-style clock
function nyLocalMs(ms) {
    const year = new Date(ms).getUTCFullYear();
    const dstStart = Date.UTC(year, 2, nthSunday(year, 2, 2), 7);  // 2:00 EST, 2nd Sunday of March
    const dstEnd = Date.UTC(year, 10, nthSunday(year, 10, 1), 6);  // 2:00 EDT, 1st Sunday of November
    return ms + ((ms >= dstStart && ms < dstEnd) ? -4 : -5) * 3600000;
}

const DAY_MS = 86400000;
// a usable, non-negative number, or null
function amount(v) {
    const n = Number(v);
    return (v === undefined || v === null || !isFinite(n) || n < 0) ? null : n;
}

class cumDeltaLine {
    init() {
        this.barMs = null;     // timestamp of the bar being processed
        this.curDelta = null;  // delta of the forming bar
        this.sessKey = null;   // which session the total belongs to
        this.cumBase = 0;      // total of the session's closed bars
    }

    map(d) {
        const props = this.props;

        const raw = typeof d.timestamp === "function" ? d.timestamp() : d.timestamp;
        const ms = new Date(raw).getTime();
        const sessKey = Math.floor((nyLocalMs(ms) - 18 * 3600000) / DAY_MS); // sessions start 18:00 New York

        // The live bar is recalculated on every tick. Closed bars are added to
        // the total once, when the next bar starts; the forming bar is kept separate.
        if (ms !== this.barMs) {
            if (this.curDelta !== null) this.cumBase += this.curDelta;
            this.barMs = ms;
            if (sessKey !== this.sessKey) {
                if (props.resetEachSession !== false) this.cumBase = 0; // new session: start again
                this.sessKey = sessKey;
            }
        }

        const buys = typeof d.offerVolume === "function" ? amount(d.offerVolume()) : null;
        const sells = typeof d.bidVolume === "function" ? amount(d.bidVolume()) : null;
        const delta = (buys !== null && sells !== null) ? buys - sells : 0;
        this.curDelta = delta;

        return {
            cumDelta: this.cumBase + delta,
            zero: 0
        };
    }
}

module.exports = {
    name: "cumDeltaLine",
    description: "Cumulative Delta Line",
    calculator: cumDeltaLine,
    tags: ["Custom"],
    inputType: meta.InputType.BARS,
    areaChoice: meta.AreaChoice.NEW,
    params: {
        // start again at zero when each session opens (18:00 New York)
        resetEachSession: predef.paramSpecs.bool(true)
    },
    plots: {
        cumDelta: { title: "Cumulative delta" },
        zero: { title: "Zero", displayOnly: true }
    },
    plotter: [
        predef.plotters.singleline("zero"),
        predef.plotters.singleline("cumDelta")
    ],
    schemeStyles: {
        dark: {
            cumDelta: predef.styles.plot("#ce93d8"),
            zero: predef.styles.plot("#555555")
        },
        light: {
            cumDelta: predef.styles.plot("#8e24aa"),
            zero: predef.styles.plot("#bbbbbb")
        }
    }
};
