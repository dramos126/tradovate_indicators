# Tradovate indicators

One Tradovate custom indicator per file in `indicators/`. The owner pastes each
file whole into Tradovate's Code Explorer, so every file must stand alone: no
shared modules of our own, only Tradovate's `./tools/predef`, `./tools/meta`
and `./tools/graphics`. Duplicate small helpers rather than share them.

After a change: `node test/smoke.js` (no install needed), and give the owner
the full updated file to paste. Only they can see it on a real chart, so say
what was and wasn't verified.

The repo is public. Commit with the owner's GitHub no-reply address, never a
personal one: `git -c user.email=31302537+dramos126@users.noreply.github.com
commit ...` (the checkout's own git config may still hold a personal address,
and can't be changed from a chat). `main` is protected by a ruleset that the
owner bypasses; Outpost's push lands on `main` through that bypass.

## What Tradovate actually does (found on a live chart, Dec 2026)

The docs (tradovate.github.io/custom-indicators) leave these out:

- `graphics` drawings render **behind** plotter output (histograms, lines).
  Text or a box drawn with graphics gets covered by the bars.
- A `Container` with `transformOps: [{ tag: "ZIndex", zIndex: 1 }]`,
  `global: true` and `origin: { cs: "frame", h: "left", v: "top" }` brings
  panel-pinned drawings in front of the bars (Volume Insight's legend).
  `zIndex: 1000` made the whole container disappear.
- Per-bar graphics in grid space (`du(index)`, `du(value)`) wrapped in such a
  Container did not show at all. Unwrapped they do: Sessions shades each bar
  with a `Shapes` rectangle at `du(index - 0.5)`, `du(1)` wide.
- `fillStyle.opacity`: the docs say 0–1, and 0.85 does render as an almost
  solid box (Volume Insight's legend, inside a Container). Outside a
  Container it reads as a percentage: S/R Zones' price bands showed nothing at
  0.08 and a faint visible tint at 2, like Sessions' 1–2. For shading on the
  price chart, use percent values of 1 and up.
- A `Shapes` `Polygon` with corners at `du(index)` / `du(price)`, and
  `op(du(index), "+", px(5000))` to reach the right edge, draws a price band
  (S/R Zones). Its corners are exact, unlike `Rectangle`, whose anchor point
  and du-height direction are undocumented.
- Label text did not show "×" (U+00D7): "R ×2" came out as "R 2". Keep label
  text to plain ASCII.
- `textAlignment: "rightBelow"` puts the text to the right of and below its
  point, which is what you want for a top-left label.
- The `dots` plotter draws small dots, and `lineWidth` in its style did not
  make them noticeably bigger. For a marker that has to be seen, use a second
  `histogram` plotter listed **before** the main one, with a taller value: it is
  drawn behind, so only its top shows as a coloured cap (Volume Insight's caps).
- Each indicator gets one panel (`areaChoice`); a second panel means a
  second indicator.
- Bid/ask volume: `d.offerVolume()` = bought at the ask, `d.bidVolume()` =
  sold at the bid.
- `map()` is called again on every tick for the live bar, so running totals
  must keep the forming bar separate and commit it once when the next bar's
  timestamp appears (see either indicator).
- A bar keeps whatever `graphics` it returned last. Anything drawn only on the
  newest bar (labels, edge-to-edge lines) must be left out in the last second
  before the bar closes, or every finished bar keeps a copy. Levels does this
  with `liveBarOpen()` / `labelOffset()`, using `Date.now()`.

Also used in the owner's working indicators (Levels):

- `LineSegments` with `infiniteStart` / `infiniteEnd` draws a line across the
  whole chart, or from the newest bar to the right edge.
- Label text does not accept transparent colours. To fade a label, blend its
  colour toward black (`dimmed()` in Levels).
- `predef.styles.plot()` takes a style object (`color`, `lineWidth`,
  `lineStyle`: 1 solid, 2 three-one, 3 short dashes, 4 long dashes with short
  gaps, 5 long dashes with long gaps (DashLineStyle), `opacity` 0–100) as well as a colour.
  Returning `style: { plotName: { opacity } }` from `map()` overrides a
  plot's style for that bar.

The smoke test pins `Date.now()` to the last made-up bar, because Levels
checks the clock to decide which session is current.
