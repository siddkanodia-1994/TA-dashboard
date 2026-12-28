# Project notes

## Decisions (27 Dec 2026)
- Users: owner and colleagues only. Swing horizon (weeks). Coverage: all NSE and BSE.
- Wanted: refresh every 15 minutes and a broker feed. Email alerts were dropped (27 Dec).
- Database: add one on a free plan, Neon or Supabase. Not started.
- Signals are deterministic code. Any AI-written text must use computed values only.

## Layout
- lib/engine: indicators, DeMark, patterns, Elliott. lib/analyze.ts assembles a stock view.
- lib/calls.ts: permanent log of calls (tables `calls` and `signals`, created on first use). Raise `RULES_VERSION` when a signal or level rule changes.
- lib/record.json: universe backtest on all NSE and BSE companies above ₹500 crore, the owner's rule for every past record (27 Dec; `MIN_CAP` in research/common.ts, applied to lib/universe.json). Of 1,982 such companies, 1,618 have enough history, or 1,561 for "waves". Survivorship biased, because the list holds companies worth over ₹500 crore today. About a fifth trade under ₹1 crore a day, so their past entries may not have been fillable. research/universe.py saves the price files that every research script reads. All scripts together take about 5 minutes; give Node 5 GB (`NODE_OPTIONS=--max-old-space-size=5000`), and run them in separate copies if in parallel, because each rewrites record.json. The TypeScript signals matched the Python backtest on 12 stocks (1,713 signals, no mismatch).
- Keep the no-look-ahead test passing. If a signal rule changes, rerun the backtest before showing its record.

## Page tabs
- app/tabs.ts lists the page tabs (Chart, Indicators, Wave 3 stocks). app/page.tsx shows the search box and tab bar on every tab, and keeps `?s=` and `?tab=` in the address. To add a tab, add it to `TABS` and render it in page.tsx.

## Indicators section
- It has its own tab. The Chart tab shows only the daily and weekly summary (`Glance`).
- lib/panel.ts builds every reading, tag, meaning and rank; app/Indicators.tsx only draws them. No combined buy or sell score, by the owner's choice of scope.
- Supertrend (10, 3) and Ichimoku (9, 26, 52, cloud shifted 26 bars) are the only extra indicators the owner wants. They left out Stochastic, MFI and more candlesticks (27 Dec). Both match the hand analyses of seven stocks to within a rupee, apart from weekly charts where those analyses counted an extra bar.
- Ranks compare a reading with the stock's own past (500 days, 260 weeks). Volume uses the last finished day or week. The readings have not been backtested.
- Nifty closes come from `nifty()` in lib/data.ts; if that fails, only the "Strength vs Nifty 50" row is empty.

## Summary card levels
- lib/engine/levels.ts. Swings are 6%. Confirmation is the nearest swing high above the price, and targets are the next ones up. Support is the latest swing low at least 1 ATR (`ROOM`) below the price. A closer low is named in the text but does not cancel the view.
- Support is worked out afresh each day, so it can move to a lower swing low as price nears it, before any close below it.
- lib/record.json "levels" is written by research/levels.ts. Rerun it when a rule in levels.ts changes. Finding: the room halved closes below support within 5 days (19% to 9% on 1,618 stocks), but neither the old nor the new levels did better than random days. The owner had the record sentence taken off the card (27 Dec), so do not add it back.
- The card's chart has Daily, Weekly and Monthly buttons, and the owner chose to recalculate the levels on each (27 Dec). `LEVEL_FRAMES` holds each swing size (6%, 12%, 20%). The owner also chose candles and separate range buttons (6M to 10Y). Every view uses true candles (the owner turned down joining days together): when a period's candles would be thinner than `WIDTH` allows, the chart opens on the latest ones (on a computer about a year of days, two years of weeks or four years of months) and scrolls back through the rest, on every timeframe by the owner's choice. While scrolled back, the price scale follows the visible candles and levels outside it show as faded tags. The card opens on daily and 5 years, weekly on 5 and monthly on 10 (`START` in app/Summary.tsx). research/frames.ts tests the weekly and monthly levels and writes "levelFrames" in lib/record.json; rerun it when a rule in levels.ts changes. On all companies above ₹500 crore no timeframe clearly beat random days (target 1 first: weekly 79% against 78% on 1,593 stocks, monthly 78% against 77% on 1,302). Only the daily levels go to the call log and to the general levels on the main chart.
- Extra lines on the card's chart, by the owner's choice (27 Dec), each with a tick box in the "Lines" menu that the browser remembers: the weekly and monthly support and confirmation on the daily view only (off at first), and EMAs of 20, 50, 100 and 200 days (`emaLine()`, from daily closes on every timeframe), in blues that darken with length. The trend note and the uptrend tag use simple averages, so "200-day simple average" can differ from EMA 200.
- app/Summary.tsx draws the card in the design the owner picked from three (27 Dec, "labels on the chart"): price at the top right, one slim row of controls, then app/LevelsChart.tsx with each level's name, price and distance at the end of its line, a row of short notes, and the Elliott text folded away. There is no table beside the chart. Below 640 pixels the chart shows prices only and a small table follows. The owner asked for a clean, professional look, so give each number one place and do not add paragraphs or filled colour blocks. app/Menu.tsx is the pop-up panel shared with the Wave 3 tab.

## Elliott counts
- lib/engine/elliott.ts. Rules decide if a count exists: wave 2 stays beyond the start of wave 1, wave 3 is never the shortest, wave 4 stays out of wave 1 (except in a diagonal). Wave 3 and diagonal wave lengths are measured as shares of price (log), not rupees; for wave 3, lengths within 1% count as equal (EPACK depends on this). A diagonal's 1-3 and 2-4 lines must converge (contracting) or diverge (expanding). An expanding diagonal is never wave (1), and in the bigger picture it is tried only after the five-wave searches. Ours on top: a wave is done only after price turns by the swing size, a count starts at the extreme of the 30 bars before it, and wave 2 retraces 38.2-78.6%.
- The Elliott view draws the preferred count from its first wave, with its own confirm, cancel and target levels. "Weak fit" means under half its guidelines are met.
- Guidelines (subwaves, alternation, proportions) are listed as met or not met and never create a count. Also read: zigzag, flat, triangle, ending diagonal. lib/engine/forms.ts names every shape from its prices: regular, expanded and running flats; contracting, running, ascending, descending and expanding triangles; contracting and expanding diagonals (ending or leading); double (W-X-Y) and triple (W-X-Y-X-Z) corrections; truncated fifths; extensions. Rarer readings never replace a normal count in the bigger picture: they appear under "Other valid readings".
- Swings: 12% daily and 22% weekly, then 8% and 15% if nothing qualifies. `wave12()` holds the shared wave 1 and 2 rules; the wave 3 list must use it.
- lib/engine/bigpicture.ts is the "Bigger picture", shown first: the highest and lowest price of the window (750 days or 520 weeks) give the move before and the origin, then wave (1) and wave (2) by extremes. Each leg is split into five waves only if the rules pass, otherwise three, and a three whose last leg is also a three is W-X-Y. If the largest move is a valid five and 23.6-78.6% has been given back, it is wave (1) itself (`trend`). A higher top after wave (1) followed by a fall below the first pullback is an expanded flat, so wave (1) ends at the first top. If the largest move is three legs with the third longer than the first, and the move since then stays out of the first leg, it is waves (1) to (3) with wave (4) forming (stages "wave 4" and "wave 5 possible"). With less than 23.6% given back, the same three legs are waves (1) to (3) with `trend` and stage "wave 3", if wave (2) gave back 38.2-78.6% and the move has passed every earlier price in the history; otherwise they stay A-B-C (stage "turning"). Quality Power is the reference case. Wave (3) must be an impulse: a diagonal or anything else is stated on the page, with A-B-C as the alternative. record.json "waves.running" is its record (new extreme before the wave (1) end). Test cases to keep: the stocks analysed by hand in the chat "Suraksha Diagnostics stock analysis" (Suraksha, Bharat Bijlee, Nippon AMC, HDFC AMC, CleanMax, EPACK, Olectra, SPML, Digikore, Tips Music; on Tips daily the direction matches but wave (1) ends at 850 instead of 741). `hurdle` is the last swing of the move before that price has not passed. The Bharat Bijlee test holds the reference case. "Latest swings" is elliott.ts.
- lib/engine/nesting.ts fits the daily count inside the weekly one: the weekly count is read first, and the daily count must contain the end of the weekly correction (wave (2) or (4)) and point the same way, unless that correction is still open. If the daily chart's own count fails this, one starting at the weekly turning point is used. It is never forced: five waves into that point, or no valid count, is shown as a conflict. Always get the daily count from `dailyReading()`, not from `bigPicture()` alone. In 2,338 past cases where the two methods differed, weekly-first reached confirmation 72% (chance 66%) against 52% (chance 58%).
- lib/record.json "waves" is written by research/waves.ts. Rerun it when a rule changes. Finding: counts reach their confirmation level about as often as chance, so always show the record.

## Wave 3 stocks tab
- The owner's choices (27 Dec): all NSE and BSE stocks above ₹500 crore, one refresh a day after the close, 20 trading days on the list after wave 3 starts, rising and falling stocks in separate lists, and a default limit of ₹1,000 crore that the browser remembers. They approved the scheduled job and its table.
- `COLUMNS` in app/Wave3.tsx defines every column. The Columns menu hides them, and the browser remembers it; `START_HIDDEN` lists those hidden at first. Every heading sorts its list on click (`sort` on each column, `sortLines()`); each list keeps its own order in the browser. The owner wants this tab tidy: one row of controls, the past record in one line, and explanations under "How to read this list". "Target upside" is the average of the two targets against the price (`targetMove()`).
- lib/wave3.ts: rules and filtering. The list opens on `dailyReading()` from lib/engine/nesting.ts, the same daily "Bigger picture" reading a stock's page shows first, with the weekly reading and whether the daily count fits inside it. `wave12()` at 12% and 8% are the other two views. app/Wave3.tsx draws the tab. If a wave rule changes, rerun research/wave3.ts.
- Finding: falling counts reached their level less often than chance (68% against 72%), so the tab says so. Keep that line while it is true.
- lib/universe.json is written by research/universe.py: each company's market cap on a reference day, which `read()` moves by the price since. NSE and NSE SME stocks use NSE's daily market cap file, BSE-only stocks AMFI's half-year average. Rerun it every quarter, or new listings and share issues are missed, and update the AMFI file name every half year. About 50 BSE-only companies are skipped because Yahoo has too little history to size them.
- lib/scan.ts is the daily scan, called at app/api/scan by the schedule in vercel.json (17:00 IST, weekdays, production only). It saves one row per day in `wave3_scans` and never changes it. It does nothing if the day is saved or the market is open, and saves nothing if over 10% of price requests fail. A preview runs the scan without saving. The middleware leaves this address open; set `CRON_SECRET` in Vercel to refuse other callers.
- The tab shows the latest saved list, or lib/wave3.json (from research/wave3.ts) if there is none or it is newer.

## Chart patterns
- lib/engine/shapes.ts: seventeen shapes with outline, stop and targets (62% and 100% of the measured move). Rectangles, symmetrical triangles and broadening patterns can break either way: the downside twin is named "... breakdown" and is shown once with the other while forming. lib/explain.ts: text for the panel that follows the chart toggle.
- Any volume confirms a breakout. Under 1.5 times the average is labelled light. Do not bring the volume rule back: it hid 41% of daily breakouts, and light ones did about as well. The signals in patterns.ts still need volume, because they must match research/backtest.py.
- Cups and rounding bottoms cover 7 to 65 weeks. Flags exist on daily charts only, because they last under three weeks.
- lib/record.json "patterns" (records = daily, weekly) is written by research/patterns.ts. Rerun it when a rule in shapes.ts or patterns.ts changes. Finding (1,618 stocks): most patterns reached target 1 about as often as random days. On daily charts five did 5 to 8 points better (rounding bottom, symmetrical triangle, descending triangle, and the rectangle and broadening breakdowns), but the two bullish ones did not clearly beat the average stock over the next 60 days. Always show the record beside the targets.
- Order in the list: clear shapes first, with points off for a breakout level over 5% away, an old breakout, or price back on the wrong side of the breakout level (`back`, shown as "slipped back"). A forming pattern over 20% (weekly 32%) from its breakout level is not listed.
- Broadening patterns must start at least 15% as wide as they end, and their lines are followed only until the gap is 1.35 times that at the last turn. Before (27 Dec), half of those listed opened almost from a point, and breakout levels ran up to 62% from price.
- lib/record.json "stages" is written by research/stages.ts: how often a forming pattern breaks out before its stop, and what follows a breakout that slips back. Both are about the same as chance. Rerun it with research/patterns.ts.

## Support, resistance and price action (Patterns view)
- lib/engine/zones.ts: a zone is a band no wider than one ATR (daily 1.2-4%, weekly 2-6%) with two or more swing turns (6% daily over 500 days, 10% weekly over 260 weeks), and zones sit at least 1.5 widths apart. Its role depends only on where price is. `zoneEvents()` lists breaks, failed breaks, retests and turns, comparing each bar with the zones known the evening before. `structure()` is the order of the last two highs and lows.
- lib/zone-study.ts writes the text; app/zone-bands.ts shades the zones, and a checkbox hides them. A pattern's text lists the zones on the way to target 2.
- lib/record.json "zones" is written by research/zones.ts. Rerun it when a rule in zones.ts changes. Finding: zones held as often as levels placed at random the same distance away (daily support 38% against 38%, resistance 38% against 39%), more touches did not help, and no event beat random days by more than about 2 points. So zones carry no strength rating, and the record is always shown.
- No candlestick patterns here: the owner left them out on 27 Dec.
- These zones differ from the summary card's support and confirmation, which are single swings (levels.ts).

## Unfinished bars and demergers
- An unfinished day or week (`done` in lib/analyze.ts) can hit a stop or target but cannot confirm a pattern or a divergence. Signals on it carry `provisional`.
- `adjust()` in lib/data.ts scales prices before a fall of over 30% overnight that holds to the close: a simple ratio is a split or bonus, anything else is treated as a demerger, with a warning. Smaller demergers are not detected.
- Yahoo's own weekly bars add a duplicate live bar. Always build weeks with `weekly()`.
- Reward to risk is measured from the confirmation level, not from today's price.

## DeMark
- lib/engine/demark.ts. A new setup on the same side restarts a running countdown only if it reaches 22 bars or its true range is 100-200% of the setup before it (Symbolik's published rule; older texts say 18 bars). An opposite setup always replaces it. research/backtest.py holds the same rule for buys. Change both together.
- Also shown: perfected 9s, "+" where the 13 against 8 rule put off a 13, and a risk level after a 13. Symbolik names the risk level but gives no formula. Ours is one true range beyond the most extreme bar, the commonly used version, not checked against a primary source.
- Levels on the DeMark chart come from `demarkPlan()`: the latest 9 or 13 still in play (60 days or 26 weeks). Trigger is a finished close beyond the close four bars earlier (a price flip), so it moves each bar until passed. Support (resistance for sells) is the risk level, one true range beyond the extreme, and only a close beyond it fails. Target is the setup's TDST level. DeMark names no target, so this is our choice. With no signal in play, the general daily levels are drawn. Finding: the target was reached about as often as from random days (weekly buy 13s did worse), so always show the record.
- app/demark-marks.ts draws the counts as a chart primitive, because the library's own markers overlap. In the DeMark view the mouse wheel does not zoom and bars stay at least 5 pixels wide, because scrolling the page over the chart used to zoom out until the 1 to 8 could not be drawn.
- lib/record.json "buy" and "warn" are written by research/backtest.py, run from a folder that holds data/*.json. "demark" (daily and weekly, all four signals) is written by research/demark.ts.

## RSI study
- lib/engine/rsi.ts: regular and hidden divergences (closing prices, swings held 5 bars, RSI at least 3 points apart, trigger, stop, targets at 1 and 2 times risk), failure swings, 50-line crosses, spells, range and RSI trendlines. lib/rsi-study.ts: text and drawing data for the RSI view. RSI is fixed at 14 periods. The Indicators "RSI divergence" row uses the same rules.
- lib/record.json "rsi" (daily and weekly) is written by research/rsi.ts. Rerun it when a rule in rsi.ts changes. `held` is the share of divergences seen on their first bar that go on to confirm (25%). Finding: no clear edge except a small one for hidden bearish divergence on daily charts, so keep the record beside the levels.
- research/common.ts holds the shared loader and benchmarks: 60 days ahead on daily charts, 26 weeks on weekly.

## State (27 Dec 2026)
- Version 1 is deployed on Vercel (project `ta-dashboard`); pushes to `main` deploy to production.
- Prices come from Yahoo. BSE listings with under 250 days fall back to the NSE listing of the same company.
- `npm test` (65 tests) and `npm run build` pass. The call log is off until `DATABASE_URL` is set, and only production writes to it.
- The log covers stocks someone opens, not the whole market, so its score is not a fair sample until the screener (step 3) logs every stock. Bars logged before 16:00 IST are marked provisional.
- The owner wants colleagues-only access. First confirm that `APP_PASSWORD` is set in Vercel and that this repository is private.

## Next
1. Free database. Suggested: Neon, via the Vercel Marketplace. Its free plan does not pause idle projects as Supabase's does, and the owner's Supabase account already holds two projects. Recheck current limits, and ask the owner before creating anything.
2. Score the logged calls (use rows with `provisional = false`, and adjust old prices for later splits using the logged price); then a watchlist. Keep database credentials in Vercel environment variables, never in the repository.
3. Screener across the universe on a schedule.
4. Broker feed adapter in lib/data.ts. Check the broker's terms first: Kite restricts showing its data to others, and its token needs a daily login.
5. Make research/ scripts write lib/record.json directly.

## Background
- Plan, backtest and risk audit: "Technical analysis dashboard: plan, backtest and questions" (the owner's Claude doc).
- Public launch would need a licensed data feed and possibly SEBI research analyst registration.
