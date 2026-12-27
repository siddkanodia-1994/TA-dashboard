# Project notes

## Decisions (27 Dec 2026)
- Users: owner and colleagues only. Swing horizon (weeks). Coverage: all NSE and BSE.
- Wanted: refresh every 15 minutes and a broker feed. Email alerts were dropped (27 Dec).
- Database: add one on a free plan, Neon or Supabase. Not started.
- Signals are deterministic code. Any AI-written text must use computed values only.

## Layout
- lib/engine: indicators, DeMark, patterns, Elliott. lib/analyze.ts assembles a stock view.
- lib/calls.ts: permanent log of calls (tables `calls` and `signals`, created on first use). Raise `RULES_VERSION` when a signal or level rule changes.
- lib/record.json: universe backtest (477 current Nifty 500 names, survivorship biased). The TypeScript signals matched the Python backtest on 12 stocks (1,713 signals, no mismatch).
- Keep the no-look-ahead test passing. If a signal rule changes, rerun the backtest before showing its record.

## Page tabs
- app/tabs.ts lists the page tabs (Chart, Indicators). app/page.tsx shows the search box and tab bar on every tab, and keeps `?s=` and `?tab=` in the address. To add a tab, add it to `TABS` and render it in page.tsx.

## Indicators section
- It has its own tab. The Chart tab shows only the daily and weekly summary (`Glance`).
- lib/panel.ts builds every reading, tag, meaning and rank; app/Indicators.tsx only draws them. No combined buy or sell score, by the owner's choice of scope.
- Ranks compare a reading with the stock's own past (500 days, 260 weeks). Volume uses the last finished day or week. The readings have not been backtested.
- Nifty closes come from `nifty()` in lib/data.ts; if that fails, only the "Strength vs Nifty 50" row is empty.

## Chart patterns
- lib/engine/shapes.ts: eleven chart patterns with outline, stop and targets (62% and 100% of the measured move). lib/explain.ts: text for the panel that follows the chart toggle.
- lib/record.json "patterns" is written by research/patterns.ts, which runs the dashboard's own code on 492 stocks. Rerun it when a rule in shapes.ts or patterns.ts changes. Finding: targets were reached about as often as from random days, so always show the record beside the targets.

## RSI study
- lib/engine/rsi.ts: regular and hidden divergences (closing prices, swings held 5 bars, RSI at least 3 points apart, trigger, stop, targets at 1 and 2 times risk), failure swings, 50-line crosses, spells, range and RSI trendlines. lib/rsi-study.ts: text and drawing data for the RSI view. RSI is fixed at 14 periods. The Indicators "RSI divergence" row uses the same rules.
- lib/record.json "rsi" is written by research/rsi.ts (492 stocks, daily only). Rerun it when a rule in rsi.ts changes. Finding: no clear edge except a small one for hidden bearish divergence, so keep the record beside the levels.

## State (27 Dec 2026)
- Version 1 is deployed on Vercel (project `ta-dashboard`); pushes to `main` deploy to production.
- Prices come from Yahoo. BSE listings with under 250 days fall back to the NSE listing of the same company.
- `npm test` (25 tests) and `npm run build` pass. The call log is off until `DATABASE_URL` is set, and only production writes to it.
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
