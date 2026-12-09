// Stand-in for Tradovate's ./tools/predef, just enough for the smoke test.
module.exports = {
    paramSpecs: {
        period: (def) => ({ type: "number", def }),
        number: (def, step, min) => ({ type: "number", def, step, min }),
        bool: (def) => ({ type: "bool", def }),
        color: (def) => ({ type: "color", def }),
        enum: (choices, def) => ({ type: "enum", choices, def })
    },
    styles: {
        plot: (color) => ({ color, lineWidth: 1 }),
        dash: (color) => ({ color, lineWidth: 1, lineStyle: 3 })
    },
    plotters: {
        singleline: (field) => ({ type: "line", fields: [field] }),
        multiline: (fields) => ({ type: "multiline", fields }),
        dots: (field) => ({ type: "dots", field }),
        histogram: { type: "histogram" },
        columns: (field) => ({ type: "columns", field })
    },
    filters: {
        isNumber: (v) => typeof v === "number" && isFinite(v)
    }
};
