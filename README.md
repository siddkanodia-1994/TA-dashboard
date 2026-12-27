# TA Dashboard

Search an NSE or BSE stock and get trend state, key levels, targets, Elliott wave counts, DeMark, chart patterns, RSI divergences and the measured record of each signal. Not investment advice.

## Run

    npm install
    npm run dev
    npm test

To refresh the chart pattern records, download prices with `research/download.py`, then run `npx tsx research/patterns.ts <data folder>`. For the RSI study records, run `npx tsx research/rsi.ts <data folder>`.

## Access
The deployment should stay behind Vercel Authentication. For colleagues outside the Vercel team, set the `APP_PASSWORD` environment variable and then relax Vercel Authentication.

## Data
Yahoo Finance (unofficial, delayed; private prototype only). `lib/data.ts` is the only file to replace for a licensed or broker feed. Public display of exchange data needs a licence, and publishing recommendations may need SEBI research analyst registration.

## Call log
When `DATABASE_URL` (any Postgres) is set in production, each stock opened is saved once per trading day before 16:00 IST (provisional) and once after (final), with its levels, trend state and recent signals. Rows are never changed. See `lib/calls.ts`.
