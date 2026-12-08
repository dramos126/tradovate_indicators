// Session VWAP for Tradovate (overnight VWAP with standard deviation bands)
//
// - Volume-weighted average price for the whole futures session: anchored to
//   the 18:00 New York reopen and running through the overnight and the cash
//   session to the 17:00 close. Starts again at each 18:00 reopen.
// - Like Tradovate's built-in VWAP, plus standard deviation bands.
// - Shows nothing for a session it can't calculate properly, rather than a
//   wrong line: the chart's history starts partway through that session, or
//   the chart's bars don't start at the reopen.
//
// Standard deviation bands: up to three pairs of dashed lines above and below
// the VWAP. Each has its own checkbox (showBand1, showBand2, showBand3) and
// distance in standard deviations (bandMult1/2/3, default 1, 2 and 3). All
// three are off by default. The deviation is volume-weighted, measured over
// the same bars as the VWAP. Because the session starts at 18:00, by the 09:30
// cash open the bands already reflect the whole night.
//
// Look: white at 30% opacity, the VWAP solid and the bands in short dashes
// (Cash Session VWAP's line is long dashes, so the two can be told apart).
// All can be changed in Line Styles.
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
const mod1440 = (m) => ((m % 1440) + 1440) % 1440;
// a numeric setting, or its default when the saved settings don't have it yet
const num = (v, def) => (v === undefined || v === null || !isFinite(Number(v))) ? def : Number(v);

class SessionVWAP {
    init() {
        this.barMs = null;      // timestamp of the bar being processed
        this.prevBarMs = null;  // timestamp of the bar before it
        this.sessKey = null;    // which session the VWAP belongs to
        this.valid = false;     // can this session's VWAP be trusted?
        this.basePV = 0;        // price x volume of the session's closed bars
        this.baseVol = 0;
        this.barPV = 0;         // the bar currently forming
        this.barVol = 0;
        // For the bands: volume x (price - ref) squared. Prices are measured
        // from the session's first price (ref) so the sums stay small and exact.
        this.ref = null;
        this.baseDV = 0;        // volume x (price - ref), closed bars
        this.baseDV2 = 0;       // volume x (price - ref)^2, closed bars
        this.barDV = 0;         // the same for the bar currently forming
        this.barDV2 = 0;
    }

    map(d) {
        const props = this.props;
        const start = num(props.startHour, 18) * 60 + num(props.startMinute, 0);

        const raw = typeof d.timestamp === "function" ? d.timestamp() : d.timestamp;
        const ms = new Date(raw).getTime();
        const local = nyLocalMs(ms);
        const mins = mod1440(Math.floor(local / 60000));               // minutes after midnight, New York
        const sessKey = Math.floor((local - start * 60000) / DAY_MS);  // changes at each reopen

        // The live bar is recalculated on every tick, so bar-to-bar state only
        // moves forward when a new bar starts.
        const newBar = ms !== this.barMs;
        if (newBar) {
            this.prevBarMs = this.barMs;
            this.barMs = ms;
        }

        if (sessKey !== this.sessKey) {
            // First bar of a new session: start a fresh VWAP.
            this.sessKey = sessKey;
            this.basePV = 0;
            this.baseVol = 0;
            this.barPV = 0;
            this.barVol = 0;
            this.ref = null;
            this.baseDV = 0;
            this.baseDV2 = 0;
            this.barDV = 0;
            this.barDV2 = 0;
            // Trust it only if (a) the chart has a bar from before this one, so
            // we know nothing earlier in the session is missing, and (b) this
            // bar starts at the reopen (2 minutes of slack for non-time charts).
            this.valid = this.prevBarMs !== null && mod1440(mins - start) <= 2;
        } else if (newBar) {
            // The previous bar has closed: commit it.
            this.basePV += this.barPV;
            this.baseVol += this.barVol;
            this.baseDV += this.barDV;
            this.baseDV2 += this.barDV2;
        }

        // The forming bar is kept separate and overwritten, never accumulated.
        const typical = (d.high() + d.low() + d.close()) / 3;
        this.barVol = d.volume();
        this.barPV = typical * this.barVol;
        if (this.ref === null) this.ref = typical;
        const dev = typical - this.ref;
        this.barDV = this.barVol * dev;
        this.barDV2 = this.barVol * dev * dev;

        if (!this.valid) return {};
        const vol = this.baseVol + this.barVol;
        if (!vol) return {};

        const vwap = (this.basePV + this.barPV) / vol;
        const out = { vwap: vwap };

        // volume-weighted standard deviation of price around the VWAP
        const meanDev = (this.baseDV + this.barDV) / vol;
        const variance = (this.baseDV2 + this.barDV2) / vol - meanDev * meanDev;
        const sd = Math.sqrt(Math.max(0, variance));
        const bands = [
            ["upper1", "lower1", props.showBand1 === true, num(props.bandMult1, 1)],
            ["upper2", "lower2", props.showBand2 === true, num(props.bandMult2, 2)],
            ["upper3", "lower3", props.showBand3 === true, num(props.bandMult3, 3)]
        ];
        for (const [up, down, show, mult] of bands) {
            if (show && mult > 0) {
                out[up] = vwap + mult * sd;
                out[down] = vwap - mult * sd;
            }
        }
        return out;
    }
}

// Line styles (Tradovate's numbers): 1 solid, 3 short dashes, 4 long dashes
const SOLID = 1, SHORT_DASH = 3, LONG_DASH = 4;
// VWAP solid, bands in short dashes, all in the same colour at 30% opacity
// (each can be changed in the indicator's Line Styles)
const OPACITY = 30;
function bandStyles(color) {
    const band = predef.styles.plot({ color: color, lineWidth: 1, lineStyle: SHORT_DASH, opacity: OPACITY });
    return {
        vwap: predef.styles.plot({ color: color, lineWidth: 1, lineStyle: SOLID, opacity: OPACITY }),
        upper1: band, lower1: band,
        upper2: band, lower2: band,
        upper3: band, lower3: band
    };
}

module.exports = {
    name: "sessionVWAP",
    description: "Session VWAP",
    calculator: SessionVWAP,
    params: {
        // when the session starts (New York): the futures reopen
        startHour: predef.paramSpecs.number(18, 1, 0),
        startMinute: predef.paramSpecs.number(0, 1, 0),
        // standard deviation bands: on/off, and how many deviations from the VWAP
        showBand1: predef.paramSpecs.bool(false),
        bandMult1: predef.paramSpecs.number(1, 0.5, 0.5),
        showBand2: predef.paramSpecs.bool(false),
        bandMult2: predef.paramSpecs.number(2, 0.5, 0.5),
        showBand3: predef.paramSpecs.bool(false),
        bandMult3: predef.paramSpecs.number(3, 0.5, 0.5)
    },
    plots: {
        vwap: { title: "Session VWAP" },
        upper1: { title: "Session VWAP +1 SD" },
        lower1: { title: "Session VWAP -1 SD" },
        upper2: { title: "Session VWAP +2 SD" },
        lower2: { title: "Session VWAP -2 SD" },
        upper3: { title: "Session VWAP +3 SD" },
        lower3: { title: "Session VWAP -3 SD" }
    },
    inputType: "bars",
    tags: ["Custom"],
    schemeStyles: {
        dark: bandStyles("#ffffff"),
        light: bandStyles("#424242")
    }
};
