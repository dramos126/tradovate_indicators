// Cash Session VWAP for Tradovate
//
// - Volume-weighted average price anchored to the New York cash open
//   (default 09:30) and running to the cash close (default 16:00).
// - Resets every day. Draws nothing outside the cash session.
// - Shows nothing for a day it can't calculate properly, rather than a wrong
//   line:
//     * the chart's history doesn't reach back before that day's open, or
//     * the chart's bars don't start at the open (for example a 1-hour chart,
//       whose bars open at 09:00 and 10:00).
//
// All times are New York (Eastern) time, whatever timezone the computer or
// chart is set to. Daylight saving is handled automatically.
//
// VWAP is built from each bar's (high + low + close) / 3 times its volume, so
// it is most accurate on small bars such as 1 minute.

const predef = require("./tools/predef");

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
// a numeric setting, or its default when the saved settings don't have it yet
const num = (v, def) => (v === undefined || v === null || !isFinite(Number(v))) ? def : Number(v);

class CashSessionVWAP {
    init() {
        this.barMs = null;      // timestamp of the bar being processed
        this.prevBarMs = null;  // timestamp of the bar before it
        this.day = null;        // New York calendar day of the session being built
        this.valid = false;     // can this day's VWAP be trusted?
        this.basePV = 0;        // price x volume of the session's closed bars
        this.baseVol = 0;
        this.barPV = 0;         // the bar currently forming
        this.barVol = 0;
    }

    map(d) {
        const props = this.props;
        const start = num(props.startHour, 9) * 60 + num(props.startMinute, 30);
        const end = num(props.endHour, 16) * 60 + num(props.endMinute, 0);

        const raw = typeof d.timestamp === "function" ? d.timestamp() : d.timestamp;
        const ms = new Date(raw).getTime();
        const local = nyLocalMs(ms);
        const day = Math.floor(local / DAY_MS);                 // New York calendar day
        const mins = Math.floor((local - day * DAY_MS) / 60000); // minutes after midnight, New York

        // The live bar is recalculated on every tick, so bar-to-bar state only
        // moves forward when a new bar starts.
        const newBar = ms !== this.barMs;
        if (newBar) {
            this.prevBarMs = this.barMs;
            this.barMs = ms;
        }

        // Outside the cash session: plot nothing
        if (mins < start || mins >= end) return {};

        if (day !== this.day) {
            // First cash-session bar of a new day: start a fresh VWAP.
            this.day = day;
            this.basePV = 0;
            this.baseVol = 0;
            this.barPV = 0;
            this.barVol = 0;
            // Trust it only if (a) the chart has a bar from before this one, so
            // we know nothing earlier in the session is missing, and (b) this
            // bar starts at the open (2 minutes of slack for non-time charts).
            this.valid = this.prevBarMs !== null && (mins - start) <= 2;
        } else if (newBar) {
            // The previous bar has closed: commit it.
            this.basePV += this.barPV;
            this.baseVol += this.barVol;
        }

        // The forming bar is kept separate and overwritten, never accumulated.
        const typical = (d.high() + d.low() + d.close()) / 3;
        this.barVol = d.volume();
        this.barPV = typical * this.barVol;

        if (!this.valid) return {};
        const vol = this.baseVol + this.barVol;
        if (!vol) return {};

        return { vwap: (this.basePV + this.barPV) / vol };
    }
}

module.exports = {
    name: "cashSessionVWAP",
    description: "Cash Session VWAP",
    calculator: CashSessionVWAP,
    params: {
        startHour: predef.paramSpecs.number(9, 1, 0),
        startMinute: predef.paramSpecs.number(30, 1, 0),
        endHour: predef.paramSpecs.number(16, 1, 0),
        endMinute: predef.paramSpecs.number(0, 1, 0)
    },
    plots: {
        vwap: { title: "Cash VWAP" }
    },
    inputType: "bars",
    tags: ["Custom"],
    schemeStyles: {
        dark: { vwap: predef.styles.plot("#FFD54F") },
        light: { vwap: predef.styles.plot("#F57F17") }
    }
};
