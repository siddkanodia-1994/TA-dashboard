import { Client } from "pg";
import type { Analysis } from "./analyze";
// Permanent log of what the dashboard said, so calls can be scored later. Rows are never updated or deleted.
/** Raise this when a signal or level rule changes, so old and new calls are scored separately. 2: DeMark countdown restarts.
 * 3: reward to risk is measured from the confirmation level, demergers are adjusted.
 * 4: support is at least one ATR below the price.
 * 8: targets are the nearest past highs.
 * 9: weekly support needs half an ATR of room, and single swings count old highs as support.
 * 10: support stays until a finished bar closes below it, however close price is.
 * 12: the level engine in lib/engine/card.ts. The trigger is the top of the breakout zone and support the bottom of primary support, the prices a close must pass. A level that does not exist is null. */
export const RULES_VERSION = 12;

const SCHEMA = `
create table if not exists calls (
  symbol text not null, bar_date date not null, provisional boolean not null, rules_version int not null,
  logged_at timestamptz not null default now(), feed_time timestamptz not null, name text not null,
  price float8 not null, state text not null, trigger_level float8 not null, support float8 not null,
  target1 float8 not null, target2 float8 not null, reward_risk float8 not null,
  primary key (symbol, bar_date, provisional, rules_version)
);
create table if not exists signals (
  symbol text not null, signal text not null, signal_date date not null, provisional boolean not null, rules_version int not null,
  logged_at timestamptz not null default now(), bearish boolean not null, close float8 not null, stop float8,
  primary key (symbol, signal, signal_date, provisional, rules_version)
);
alter table calls alter column trigger_level drop not null, alter column support drop not null, alter column target1 drop not null, alter column target2 drop not null, alter column reward_risk drop not null;`;

/** True until 16:00 IST on the day of the last bar: that bar can still change, and a signal on it can disappear. */
export const isProvisional = (lastBar: string, now: Date) => now.getTime() < Date.parse(`${lastBar}T16:00:00+05:30`);

export async function saveCall(db: Pick<Client, "query">, a: Analysis, now: Date): Promise<void> {
  const provisional = isProvisional(a.lastBar, now), plan = a.cards.daily; // Only the daily levels are logged.
  await db.query(
    `insert into calls (symbol, bar_date, provisional, rules_version, feed_time, name, price, state, trigger_level, support, target1, target2, reward_risk)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict do nothing`,
    [a.symbol, a.lastBar, provisional, RULES_VERSION, a.asOf, a.name, a.price, a.state, plan?.breakout?.hi ?? null, plan?.s1?.lo ?? null, plan?.t1?.ref ?? null, plan?.t2?.ref ?? null, plan?.rr ?? null]);
  for (const s of a.recent) await db.query(
    `insert into signals (symbol, signal, signal_date, provisional, rules_version, bearish, close, stop)
     values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict do nothing`,
    [a.symbol, s.name, s.date, provisional && s.date === a.lastBar, RULES_VERSION, s.bearish, s.close, s.stop]);
}

// Skips repeat views in the same server instance, so the 15-minute refresh does not keep waking the database.
const saved = new Set<string>();
/** Never throws: a database problem must not break the stock page. Previews do not write to the real log. */
export async function logCall(a: Analysis): Promise<void> {
  const url = process.env.DATABASE_URL, env = process.env.VERCEL_ENV;
  if (!url || (env && env !== "production")) return;
  const now = new Date(), signals = a.recent.map(s => `${s.name}@${s.date}`).join();
  const key = [a.symbol, a.lastBar, isProvisional(a.lastBar, now), signals].join("|");
  if (saved.has(key)) return;
  const db = new Client({ connectionString: url, connectionTimeoutMillis: 10_000, query_timeout: 10_000 });
  db.on("error", e => console.error("Call log connection error", e.message));
  try {
    await db.connect();
    await db.query("begin");
    // One schema check at a time: simultaneous "create table if not exists" statements can collide.
    await db.query("select pg_advisory_xact_lock(7201)");
    await db.query(SCHEMA);
    await saveCall(db, a, now);
    await db.query("commit");
    saved.add(key);
    console.log(`Call logged: ${a.symbol} ${a.lastBar}`);
  } catch (e) {
    console.error(`Call not logged: ${a.symbol}`, e instanceof Error ? e.message : e);
  } finally { await db.end().catch(() => {}); }
}
