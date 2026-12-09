// Volume Insight for Tradovate
//
// One volume panel that carries three kinds of information. Cumulative delta
// is a separate indicator ("Cumulative Delta Line") with its own panel.
//
// 1. UNUSUAL VOLUME - bar brightness
//      dim bar    = ordinary volume
//      bright bar = volume at least "highVolumeMult" times the recent average
//
// 2. WHICH SIDE WAS HEAVIER - bar colour (from real bid/ask volume)
//      green = buyers heavier by at least "imbalancePercent" of the bar's volume
//      red   = sellers heavier by at least that much
//      grey  = roughly balanced, or no bid/ask data for the bar
//
// 3. EFFORT VERSUS RESULT - a coloured cap on top of the bar
//      yellow cap = heavy volume but a small price range (a lot traded, price
//                   went nowhere)
//      blue cap   = a large price range on light volume
//
// The white line is the average volume over the last "avgPeriod" bars.
//
// A colour key sits at the top-left of the panel ("showLegend" turns it off).

const predef = require("./tools/predef");
const meta = require("./tools/meta");
const { px } = require("./tools/graphics");

// a numeric setting, or its default when the saved settings don't have it yet
const num = (v, def) => (v === undefined || v === null || !isFinite(Number(v))) ? def : Number(v);
// a usable, non-negative number, or null
function amount(v) {
    const n = Number(v);
    return (v === undefined || v === null || !isFinite(n) || n < 0) ? null : n;
}
const mean = (list) => list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;

// Colour key, pinned to the top-left of the panel (pixels, not prices or bars),
// so it stays put while the chart scrolls. One line per thing being shown.
const LEGEND_LEFT = 10;   // px from the panel's left edge
const LEGEND_TOP = 34;    // px from the panel's top, below the indicator's name
const LEGEND_LINE = 14;   // px between lines
const LEGEND_FONT = 11;
const LEGEND_CHAR = 5.6;  // rough px width of one character, to size the box
const LEGEND_PAD = 6;     // px of box around the text
const PANEL = { cs: "frame", h: "left", v: "top" };  // (0,0) = panel's top-left

function legend(props) {
    const rows = [
        ["Bright bar = high volume", "#bdbdbd"],
        ["Green = buyers heavier", "#3EB242"],
        ["Red = sellers heavier", "#F23051"],
        ["Grey = balanced", "#9e9e9e"]
    ];
    if (props.showFlags !== false) {
        rows.push(["Yellow cap = heavy volume, small range", "#FFD54F"]);
        rows.push(["Blue cap = big range, light volume", "#4fc3f7"]);
    }
    if (props.showVolAvg !== false) rows.push(["White line = average volume", "#ffffff"]);

    // dark box behind the text, listed first so it is drawn underneath
    const longest = Math.max(...rows.map(r => r[0].length));
    const box = {
        tag: "Rectangle",
        position: { x: px(LEGEND_LEFT - LEGEND_PAD), y: px(LEGEND_TOP - LEGEND_PAD) },
        size: {
            width: px(Math.ceil(longest * LEGEND_CHAR) + 2 * LEGEND_PAD),
            height: px(rows.length * LEGEND_LINE + 2 * LEGEND_PAD - 2)
        },
        infiniteStart: false,
        infiniteEnd: false
    };
    const background = [
        { tag: "Shapes", key: "legendBg", global: true, origin: PANEL,
          primitives: [box], fillStyle: { color: "#000000", opacity: 0.85 } },
        { tag: "ContourShapes", key: "legendBorder", global: true, origin: PANEL,
          primitives: [box], lineStyle: { color: "#555555", lineWidth: 1 } }
    ];

    const text = rows.map(([label, color], i) => ({
        tag: "Text",
        key: "legend" + i,
        global: true,                                   // drawn once, not per bar
        origin: PANEL,
        point: { x: px(LEGEND_LEFT), y: px(LEGEND_TOP + i * LEGEND_LINE) },
        text: label,
        style: { fontSize: LEGEND_FONT, fill: color },
        textAlignment: "rightBelow"                     // text runs right of and below the point
    }));

    // lifted one layer toward the viewer so the bars and lines don't cover it
    return [{
        tag: "Container",
        key: "legend",
        global: true,
        origin: PANEL,
        transformOps: [{ tag: "ZIndex", zIndex: 1 }],
        children: background.concat(text)
    }];
}

class volumeInsight {
    init() {
        this.barMs = null;     // timestamp of the bar being processed
        this.cur = null;       // the forming bar: { volume, range }
        this.volumes = [];     // volume of the last closed bars
        this.ranges = [];      // high-low range of the last closed bars
    }

    map(d) {
        const props = this.props;
        const period = Math.max(1, Math.round(num(props.avgPeriod, 20)));

        const raw = typeof d.timestamp === "function" ? d.timestamp() : d.timestamp;
        const ms = new Date(raw).getTime();

        // The live bar is recalculated on every tick. Closed bars are committed
        // once, when the next bar starts; the forming bar is kept separate.
        if (ms !== this.barMs) {
            if (this.cur) {
                this.volumes.push(this.cur.volume);
                this.ranges.push(this.cur.range);
                if (this.volumes.length > period) this.volumes.shift();
                if (this.ranges.length > period) this.ranges.shift();
            }
            this.barMs = ms;
        }

        const volume = amount(d.volume()) || 0;
        const range = Math.max(0, d.high() - d.low());
        const buys = typeof d.offerVolume === "function" ? amount(d.offerVolume()) : null;
        const sells = typeof d.bidVolume === "function" ? amount(d.bidVolume()) : null;
        const hasSides = buys !== null && sells !== null && (buys + sells) > 0;
        const delta = hasSides ? buys - sells : 0;
        this.cur = { volume: volume, range: range };

        // averages of the closed bars before this one
        const avgVolume = mean(this.volumes);
        const avgRange = mean(this.ranges);

        const out = {};
        if (props.showVolAvg !== false && avgVolume !== null) out.volAvg = avgVolume;

        // 1 + 2: one bar, in the series that matches its side and brightness
        const high = avgVolume !== null && volume >= avgVolume * num(props.highVolumeMult, 1.5);
        let side = "neutral";
        if (hasSides) {
            const imbalance = 100 * delta / (buys + sells);
            const need = num(props.imbalancePercent, 8);
            if (imbalance >= need) side = "buy";
            else if (imbalance <= -need) side = "sell";
        }
        out[side + (high ? "High" : "")] = volume;

        // 3: effort versus result, as a coloured cap on top of the bar. The cap
        // is a taller bar drawn behind the volume bar, so only its top shows;
        // it is at least a third of the average volume tall, even on short bars.
        if (props.showFlags !== false && avgVolume !== null && avgRange !== null && avgRange > 0) {
            const capTop = volume + Math.max(volume * 0.15, avgVolume * 0.35);
            if (high && range <= avgRange * num(props.smallRangeMult, 0.75)) {
                out.absorption = capTop;
            } else if (range >= avgRange * num(props.bigRangeMult, 1.5) && volume <= avgVolume * num(props.lightVolumeMult, 0.75)) {
                out.thinMove = capTop;
            }
        }

        // colour key, sent with the newest bar only
        const isLast = typeof d.isLast === "function" ? d.isLast() : true;
        if (props.showLegend !== false && isLast) out.graphics = { items: legend(props) };

        return out;
    }
}

const COLORS = {
    neutral: "#555555", neutralHigh: "#bdbdbd",
    buy: "#2e6b31", buyHigh: "#3EB242",
    sell: "#8a2436", sellHigh: "#F23051"
};

const STYLES = {
    neutral: { color: COLORS.neutral },
    neutralHigh: { color: COLORS.neutralHigh },
    buy: { color: COLORS.buy },
    buyHigh: { color: COLORS.buyHigh },
    sell: { color: COLORS.sell },
    sellHigh: { color: COLORS.sellHigh },
    absorption: { color: "#FFD54F" },
    thinMove: { color: "#4fc3f7" },
    volAvg: predef.styles.plot("white")
};

module.exports = {
    name: "volumeInsight",
    description: "Volume Insight",
    calculator: volumeInsight,
    tags: ["Custom"],
    inputType: meta.InputType.BARS,
    areaChoice: meta.AreaChoice.NEW,
    params: {
        // bars used for the average volume and average range
        avgPeriod: predef.paramSpecs.period(20),
        // a bar is "bright" when its volume is at least this many times the average
        highVolumeMult: predef.paramSpecs.number(1.5, 0.1, 1),
        // a bar is coloured when one side is heavier by at least this % of its volume
        imbalancePercent: predef.paramSpecs.number(8, 1, 0),
        // effort versus result caps
        showFlags: predef.paramSpecs.bool(true),
        smallRangeMult: predef.paramSpecs.number(0.75, 0.05, 0),
        bigRangeMult: predef.paramSpecs.number(1.5, 0.1, 1),
        lightVolumeMult: predef.paramSpecs.number(0.75, 0.05, 0),
        // average volume line
        showVolAvg: predef.paramSpecs.bool(true),
        // colour key at the top-left of the panel
        showLegend: predef.paramSpecs.bool(true)
    },
    plots: {
        neutral: { title: "Balanced", displayOnly: true },
        neutralHigh: { title: "Balanced, high volume", displayOnly: true },
        buy: { title: "Buyers heavier", displayOnly: true },
        buyHigh: { title: "Buyers heavier, high volume", displayOnly: true },
        sell: { title: "Sellers heavier", displayOnly: true },
        sellHigh: { title: "Sellers heavier, high volume", displayOnly: true },
        absorption: { title: "High volume, small range", displayOnly: true },
        thinMove: { title: "Big range, light volume", displayOnly: true },
        volAvg: { title: "VolAvg" }
    },
    plotter: [
        // caps first, so the volume bars are drawn over them and only the top shows
        {
            type: "histogram",
            fields: ["absorption", "thinMove"]
        },
        {
            type: "histogram",
            fields: ["neutral", "neutralHigh", "buy", "buyHigh", "sell", "sellHigh"]
        },
        predef.plotters.singleline("volAvg")
    ],
    schemeStyles: {
        dark: STYLES,
        light: STYLES
    }
};
