# TradingView indicators

One Pine Script file per indicator in `tradingview/indicators/`, written for
Pine Script v6 (`//@version=6`). The owner pastes the whole file into
TradingView's Pine Editor and adds it to a chart.

There is no Pine compiler or runtime here, so nothing can be run before the
owner pastes it. Say so when handing a file over: the Pine Editor reports
compile errors at once, and the chart shows the rest.

Things to keep in mind when writing Pine:

- Functions cannot reassign global variables. Keep running state in a UDT
  object and change its fields, as `srZones.pine` does with `State`.
- On a live bar the script reruns on every tick, and `var` state (including
  arrays and objects) is rolled back before each run. Anything worked out
  from finished bars only stays correct without the "forming bar" bookkeeping
  the Tradovate versions need.
- Redraw boxes and labels on `barstate.islast`, deleting the previous ones,
  so only the current set is on the chart.
- A `for i = a to b` loop counts down when `a > b`. Guard loops over an array
  that may be empty, or that may hold a single element.
- Call `timeframe.change()` at global scope on every bar, not inside an `if`.
- Place drawings that start far back with `xloc = xloc.bar_time` and a stored
  bar `time`, not a stored `bar_index`. A box whose left edge was a
  `bar_index` 3,822 bars back failed on a live chart with "requested
  historical offset is beyond the historical buffer's limit (3821)".
