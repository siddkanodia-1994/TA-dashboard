# Project notes

## Decisions (27 Dec 2026)
- Users: owner and colleagues only. Swing horizon (weeks). Coverage: all NSE and BSE.
- Wanted: refresh every 15 minutes, a broker feed, email alerts.
- Signals are deterministic code. Any AI-written text must use computed values only.

## Layout
- lib/engine: indicators, DeMark, patterns, Elliott. lib/analyze.ts assembles a stock view.
- lib/record.json: universe backtest (477 current Nifty 500 names, survivorship biased). The TypeScript signals matched the Python backtest on 12 stocks (1,713 signals, no mismatch).
- Keep the no-look-ahead test passing. If a signal rule changes, rerun the backtest before showing its record.

## Next
1. Broker feed adapter in lib/data.ts. Check the broker's terms first: Kite restricts showing its data to others, and its token needs a daily login.
2. Watchlist, email alerts and a log of every call (needs a database, e.g. Supabase, and an email service).
3. Screener across the universe on a schedule.
4. Make research/ scripts write lib/record.json directly.
