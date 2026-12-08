// Sessions for Tradovate: background shading for the Asia and London sessions
//
// - Asia session (default 18:00-03:00 New York time): yellow background, opacity 2.
// - London session (default 03:00-08:00 New York time): light blue background, opacity 2.
// - London extension (optional, off by default; tick showLondonExtension):
//   from the London session end to 11:30, while the London exchange is still
//   open, in the same light blue at opacity 1.
// - The rest of the day is left unshaded.
// - Nothing is shaded on daily and larger charts (hideFromMinutes).
//
// All times are New York (Eastern) time, whatever timezone the computer or
// chart is set to. Daylight saving is handled automatically.

const predef = require("./tools/predef");
const { px, du } = require("./tools/graphics");

// day-of-month of the n-th Sunday of a month (UTC calendar)
function nthSunday(year, month, n) {
    const firstDow = new Date(Date.UTC(year, month, 1)).getUTCDay();
    return 1 + ((7 - firstDow) % 7) + (n - 1) * 7;
}

// minutes after midnight in New York for a given instant (plain date math, US DST rules)
function nyMinutes(ms) {
    const year = new Date(ms).getUTCFullYear();
    const dstStart = Date.UTC(year, 2, nthSunday(year, 2, 2), 7);  // 2:00 EST, 2nd Sunday of March
    const dstEnd = Date.UTC(year, 10, nthSunday(year, 10, 1), 6);  // 2:00 EDT, 1st Sunday of November
    const offsetHours = (ms >= dstStart && ms < dstEnd) ? -4 : -5;
    const ny = new Date(ms + offsetHours * 3600000);
    return ny.getUTCHours() * 60 + ny.getUTCMinutes();
}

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

class Sessions {
    init() {
        this.barMs = null;  // timestamp of the bar being processed
        this.barDur = null; // shortest gap seen between bars = the bar length (ms)
    }

    map(d) {
        const props = this.props;
        const raw = typeof d.timestamp === "function" ? d.timestamp() : d.timestamp;
        const ms = new Date(raw).getTime();
        if (ms !== this.barMs) {
            if (this.barMs !== null) {
                const gap = ms - this.barMs;
                if (gap > 0 && (this.barDur === null || gap < this.barDur)) this.barDur = gap;
            }
            this.barMs = ms;
        }
        // Sessions only apply to intraday charts. On daily and larger bars a
        // single bar spans every session, so nothing is shaded.
        const hideFrom = num(props.hideFromMinutes, 1440);
        if (this.barDur === null || (hideFrom > 0 && this.barDur >= hideFrom * 60000)) {
            return { graphics: { items: [] } };
        }
        const t = nyMinutes(ms);
        const idx = d.index();
        const items = [];

        // one full-height column behind this bar, in the session's colour
        const shade = (key, color, opacity) => ({
            tag: "Shapes",
            key: key,
            primitives: [{
                tag: "Rectangle",
                position: { x: du(idx - 0.5), y: px(0) },
                size: { height: px(4000), width: du(1) }
            }],
            fillStyle: { color: color, opacity: opacity }
        });

        if (props.showAsia !== false &&
            inWindow(t, hm(props.asiaStartHour, props.asiaStartMinute, 18, 0), hm(props.asiaEndHour, props.asiaEndMinute, 3, 0))) {
            items.push(shade("asiaSession", props.asiaColor || "yellow", num(props.asiaOpacity, 2)));
        }
        if (props.showLondon !== false) {
            const lonEnd = hm(props.londonEndHour, props.londonEndMinute, 8, 0);
            if (inWindow(t, hm(props.londonStartHour, props.londonStartMinute, 3, 0), lonEnd)) {
                items.push(shade("londonSession", props.londonColor || "#4fc3f7", num(props.londonOpacity, 2)));
            } else if (props.showLondonExtension === true &&
                inWindow(t, lonEnd, hm(props.londonExtEndHour, props.londonExtEndMinute, 11, 30))) {
                // London exchange still open, after the London session window
                items.push(shade("londonExtension", props.londonColor || "#4fc3f7", num(props.londonExtOpacity, 1)));
            }
        }

        return { graphics: { items: items } };
    }
}

module.exports = {
    name: "sessions",
    description: "Sessions",
    calculator: Sessions,
    params: {
        showAsia: predef.paramSpecs.bool(true),
        showLondon: predef.paramSpecs.bool(true),
        showLondonExtension: predef.paramSpecs.bool(false),
        // no shading on charts whose bars are this long or longer
        // (1440 minutes = daily; 0 = always shade)
        hideFromMinutes: predef.paramSpecs.number(1440, 60, 0),
        asiaOpacity: predef.paramSpecs.number(2, 1, 0),
        londonOpacity: predef.paramSpecs.number(2, 1, 0),
        londonExtOpacity: predef.paramSpecs.number(1, 1, 0),
        asiaColor: predef.paramSpecs.color("yellow"),
        londonColor: predef.paramSpecs.color("#4fc3f7"),
        asiaStartHour: predef.paramSpecs.number(18, 1, 0),
        asiaStartMinute: predef.paramSpecs.number(0, 1, 0),
        asiaEndHour: predef.paramSpecs.number(3, 1, 0),
        asiaEndMinute: predef.paramSpecs.number(0, 1, 0),
        londonStartHour: predef.paramSpecs.number(3, 1, 0),
        londonStartMinute: predef.paramSpecs.number(0, 1, 0),
        londonEndHour: predef.paramSpecs.number(8, 1, 0),
        londonEndMinute: predef.paramSpecs.number(0, 1, 0),
        londonExtEndHour: predef.paramSpecs.number(11, 1, 0),
        londonExtEndMinute: predef.paramSpecs.number(30, 1, 0)
    },
    inputType: "bars",
    tags: ["Custom"]
};
