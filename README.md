# Trading indicators

Custom chart indicators for Tradovate and TradingView, one directory per
platform. Each file is one indicator and starts with a comment explaining how
to read it and what its settings do.

## Tradovate

| Indicator | File | What it shows |
|---|---|---|
| Volume Insight | [`tradovate/indicators/volumeInsight.js`](tradovate/indicators/volumeInsight.js) | Volume bars coloured by which side was heavier (green buyers, red sellers, grey balanced), brightened when volume is unusually high, with a yellow or blue cap for effort-versus-result bars, an average-volume line, and a colour key. |
| Cumulative Delta Line | [`tradovate/indicators/cumDeltaLine.js`](tradovate/indicators/cumDeltaLine.js) | Running total of buying minus selling as a line in its own panel, reset at each 18:00 New York session open. |
| Cash Session VWAP | [`tradovate/indicators/cashSessionVWAP.js`](tradovate/indicators/cashSessionVWAP.js) | Volume-weighted average price from the 09:30 New York cash open to the 16:00 close, reset daily. White long-dashed line; optional standard deviation bands at ±1, ±2 and ±3 (off by default). Draws nothing for a day it can't calculate correctly (history too short, or bars that don't start at the open). Best on small bars such as 1 minute. |
| Session VWAP | [`tradovate/indicators/sessionVWAP.js`](tradovate/indicators/sessionVWAP.js) | Overnight VWAP for the whole futures session, from the 18:00 New York reopen to the 17:00 close, like Tradovate's built-in VWAP but with the same optional standard deviation bands as Cash Session VWAP (off by default). White solid line, so it can sit alongside the long-dashed cash VWAP. |
| Levels | [`tradovate/indicators/levels.js`](tradovate/indicators/levels.js) | Key price levels with labels: Asia and London session high/low, 15-minute opening range (high, mid, low), previous day high/low/close, overnight NY session high/low/close, running session high/low, and on 1-hour+ charts the previous and current week's open/high/low/close. Each set has its own checkbox; labels at the same price sit side by side. |
| S/R Zones | [`tradovate/indicators/srZones.js`](tradovate/indicators/srZones.js) | Up to three resistance zones above price and three support zones below, built from hourly swing highs and lows on the chart's own bars and ranked by swings, touches and how recent they are. Labels such as `R 4x` count how many times the zone has held in its current role. A zone only switches between resistance and support on a 15-minute close through it (grey while price is in or past it); its count then starts again, so a fresh flip reads plain `S` or `R`. A break that closes back inside within the hour is cancelled; each break that stands halves the zone's score, and zones fade out by score. Fill strength is each zone's score, so weaker zones look fainter. `showDetails` adds each zone's edges, breaks and score to its label. Marks places to watch, not signals. |
| Sessions | [`tradovate/indicators/sessions.js`](tradovate/indicators/sessions.js) | Background shading on the price chart for the Asia session (yellow, 18:00–03:00 New York) and London session (light blue, 03:00–08:00), with an optional London extension to 11:30. Times and colours are settings; nothing is shaded on daily and larger charts. |

### Adding one to Tradovate

1. In Tradovate, open **Code Explorer** and create a new indicator.
2. Paste the whole file in and save.
3. Add it to a chart from the indicator list (it shows under **Custom**).

Use the regular Chart, not Legacy Chart: the colour key in Volume Insight
only draws on the regular one.

**S/R Zones needs about 3 weeks of history on the chart.** Set the number of
bars the chart loads to suit the timeframe: on a 5-minute chart that is at
least 5,000 bars (2,000 bars is only about a week of MNQ), while 15-minute
charts are fine at 2,000. A 1-minute chart can't load that much, so it shows
fewer zones and a "short history" note.

### Checking changes

```
node tradovate/test/smoke.js
```

Loads every Tradovate indicator with stand-ins for Tradovate's helper modules
and runs it over made-up bars. It catches crashes and bad numbers, not how
things look, so check the chart in Tradovate as well.

## TradingView

| Indicator | File | What it shows |
|---|---|---|
| S/R Zones | [`tradingview/indicators/srZones.pine`](tradingview/indicators/srZones.pine) | The same zones, rules and labels as the Tradovate S/R Zones, drawn as boxes running to the right edge of the chart. Hover over a label for the zone's edges, breaks and score. |

### Adding one to TradingView

1. Open a chart and the **Pine Editor** tab at the bottom.
2. Start a new indicator, replace everything in the editor with the whole
   file, and save.
3. Click **Add to chart**.

S/R Zones needs about 3 weeks of history here too. If it shows a "short
history" note, scroll the chart back to load more.
