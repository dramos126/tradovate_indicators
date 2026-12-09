// Stand-in for Tradovate's ./tools/graphics, just enough for the smoke test.
module.exports = {
    px: (v) => ({ unit: "px", v }),
    du: (v) => ({ unit: "du", v }),
    op: (a, o, b) => ({ op: o, a, b }),
    min: (a, b) => ({ op: "min", a, b }),
    max: (a, b) => ({ op: "max", a, b })
};
