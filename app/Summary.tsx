"use client";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import LevelsChart, { type Average, type CardFrame, type Level } from "./LevelsChart";
import Menu from "./Menu";
import type { Analysis } from "@/lib/analyze";
import type { CardView, LevelView } from "@/lib/card";
import { type Bar, monthly, sma, weekly } from "@/lib/engine/indicators";
import { SETTINGS } from "@/lib/engine/card";
import { day, rupees, signed } from "@/lib/explain";

const FRAMES: [CardFrame, string][] = [["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"]];
/** Months of prices on the chart. A new timeframe starts on its own range. */
const RANGES: [string, number][] = [["6M", 6], ["1Y", 12], ["3Y", 36], ["5Y", 60], ["10Y", 120]];
const START: Record<CardFrame, number> = { daily: 60, weekly: 60, monthly: 120 };
const back = (d: string, months: number) => { const t = new Date(d); t.setUTCMonth(t.getUTCMonth() - months); return t.toISOString().slice(0, 10); };
/** Colours of the simple averages, by length in candles of the chart's own timeframe. Those shown together differ, and stay away from the blue, green and red of the levels. */
const COLORS: Record<number, string> = { 10: "#a02fb8", 20: "#d97706", 40: "#1f2328", 50: "#a02fb8", 100: "#0097a7", 200: "#1f2328" };
/** What is switched off, remembered by the browser. Levels from other timeframes start off, to keep the chart clean: "weekly", "monthly" or the length of an average. */
const OFF = "card-lines-off";
const BIGGER = [["weekly", "Weekly"], ["monthly", "Monthly"]] as const;
const UNITS: Record<CardFrame, string> = { daily: "days", weekly: "weeks", monthly: "months" };
const TONE: Record<string, string> = { Uptrend: "good", Downtrend: "bad" };

const ROWS: ["s1" | "s2" | "breakout" | "t1" | "t2", string, string][] = [["t2", "Target 2", "#2456c7"], ["t1", "Target 1", "#2456c7"], ["breakout", "Breakout confirmation", "#137a43"], ["s1", "Primary support", "#b3261e"], ["s2", "Major support", "#b3261e"]];
const band = (l: LevelView) => (rupees(l.lo) === rupees(l.hi) ? rupees(l.lo) : `${rupees(l.lo)} to ${rupees(l.hi).slice(1)}`);

/** Daily, weekly and monthly side by side. A level opens its reasons below the table, one at a time. */
function Levels({ cards, price }: { cards: Record<CardFrame, CardView | null>; price: number }) {
  const [open, setOpen] = useState<{ tf: CardFrame; k: (typeof ROWS)[number][0] } | null>(null);
  const shown = open && cards[open.tf]?.[open.k], view = open && cards[open.tf], name = open && ROWS.find(r => r[0] === open.k)![1];
  const row = (label: string, cell: (c: CardView) => ReactNode) => <tr key={label}><th scope="row">{label}</th>{FRAMES.map(([tf]) => <td key={tf}>{cards[tf] ? cell(cards[tf]!) : <span className="mute">Too little history</span>}</td>)}</tr>;
  const pair = (main: string, sub: string) => <>{main}<small>{sub}</small></>;
  const facts: [string, string][] = !shown || !view ? [] : [
    ["Zone", band(shown)], ["From the price now", signed((shown.ref / price - 1) * 100)], ["Source", shown.source], ...(shown.strength ? [["Strength", shown.strength] as [string, string]] : []), ["Status", shown.status],
    ...(shown.tests != null ? [["Tests", `${shown.tests}, turned away ${shown.held}`] as [string, string]] : []), ...(shown.formed ? [["Formed", shown.formed] as [string, string]] : []), ...(shown.tests != null ? [["Last held", shown.validated ?? "Not yet"] as [string, string]] : []),
  ];
  return <>
    <table className="frames">
      <thead><tr><th><span className="mute">Click a level for its reasons</span></th>{FRAMES.map(([tf, label]) => <th key={tf} scope="col">{label}</th>)}</tr></thead>
      <tbody>
        {ROWS.map(([k, label, color]) => row(label, c => { const l = c[k], on = open?.tf === c.tf && open.k === k; return l ? <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : { tf: c.tf, k })}><b style={{ color }}>{rupees(l.ref)}</b><small>{band(l).replaceAll("₹", "").replace(" to ", "–")}</small></button> : <span className="mute">None found</span>; }))}
      </tbody>
      <tbody>
        {row("Breakout status", c => <span title={c.statusWhy}>{c.status}</span>)}
        {row("Targets", c => c.targetStatus)}
        {row("Reward to risk, 1 / 2", c => c.rr == null && c.rr2 == null ? "None" : `${c.rr?.toFixed(1) ?? "none"} / ${c.rr2?.toFixed(1) ?? "none"}`)}
      </tbody>
      <tbody>
        {row("Trend", c => <span title={c.trend.why}>{c.trend.text}</span>)}
        {row("RSI (14)", c => pair(c.momentum.rsi.value.toFixed(0), c.momentum.rsi.text))}
        {row("MACD (12, 26, 9)", c => pair(c.momentum.macd.value.toFixed(Math.abs(c.momentum.macd.value) < 10 ? 2 : 1), c.momentum.macd.text))}
        {row("ADX (14)", c => c.momentum.adx ? pair(c.momentum.adx.value.toFixed(0), c.momentum.adx.text) : <span className="mute">Too little history</span>)}
        {row("ATR (14)", c => pair(rupees(c.momentum.atr.value), `${c.momentum.atr.share.toFixed(1)}% of price`))}
      </tbody>
    </table>
    {shown && view && <section className="why" aria-live="polite">
      <h2>{FRAMES.find(f => f[0] === open!.tf)![1]} {name!.toLowerCase()}: {rupees(shown.ref)}</h2>
      <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p>{shown.why} {shown.ends}</p>
      {open!.k === "breakout" && <p>{view.statusWhy} {view.volume}</p>}
      {shown.also.length > 0 && <p>Also here: {shown.also.join("; ")}.</p>}
    </section>}
  </>;
}

/** The card at the top of a stock's page. `full` adds the chart, the three timeframes and the Elliott reading. */
export default function Summary({ data, full }: { data: Analysis; full: boolean }) {
  const [chosen, setChosen] = useState<CardFrame>("daily"), tf = full && data.cards[chosen] ? chosen : "daily";
  const { price } = data, card = data.cards[tf];
  const [picked, setPicked] = useState<number | null>(null);
  // A range is offered only if the stock's history goes further back than the range before it.
  const first = data.prices[0][0], offered = RANGES.filter((_, k) => !k || first < back(data.lastBar, RANGES[k - 1][1])).map(r => r[1]);
  const months = Math.min(picked ?? START[tf], offered.at(-1)!);
  const [off, setOff] = useState<string[]>(["weekly", "monthly"]);
  useEffect(() => { try { const saved = JSON.parse(localStorage.getItem(OFF) ?? "null"); if (Array.isArray(saved)) setOff(saved); } catch { /* storage can be blocked or hold something else */ } }, []);
  const toggle = (id: string) => { const next = off.includes(id) ? off.filter(x => x !== id) : [...off, id]; setOff(next); try { localStorage.setItem(OFF, JSON.stringify(next)); } catch { /* the choice still applies to this visit */ } };
  const { bars, lines } = useMemo(() => {
    const all: Bar[] = data.prices.map(([d, o, h, l, c]) => ({ d, o, h, l, c, v: 0 })), from = back(data.lastBar, months);
    const set = tf === "daily" ? all : tf === "weekly" ? weekly(all) : monthly(all), start = Math.max(0, set.findIndex(b => b.d >= from)), closes = set.map(b => b.c);
    return { bars: set.slice(start), lines: SETTINGS[tf].averages.map(n => ({ n, color: COLORS[n], values: sma(closes, n).slice(start) })) };
  }, [data, tf, months]);
  const shown = lines.filter(e => !off.includes(String(e.n)) && Number.isFinite(e.values.at(-1)!));
  const averages: Average[] = shown.map(e => ({ color: e.color, values: e.values }));
  // On the daily view, the levels of the weekly and monthly views. Equal ones share a line.
  const bigger: { label: string; price: number; color: string }[] = [];
  for (const [id, name] of BIGGER) for (const [what, k, color] of [["breakout", "breakout", "#137a43"], ["support", "s1", "#b3261e"]] as const) {
    const at = data.cards[id]?.[k]?.ref; if (tf !== "daily" || at == null || off.includes(id)) continue;
    const same = bigger.find(b => rupees(b.price) === rupees(at) && b.color === color);
    if (same) same.label = `Weekly and monthly ${what}`; else bigger.push({ label: `${name} ${what}`, price: at, color });
  }
  const zones = ROWS.flatMap(([k, name, color]) => { const l = card?.[k]; return l ? [{ k, name: k === "breakout" ? "Breakout" : name, price: l.ref, lo: l.lo, hi: l.hi, color }] : []; });
  // After a confirmed breakout the broken zone is often the nearest support too, so the two share a line.
  const both = zones.find(z => z.k === "s1" && zones.some(q => q.k === "breakout" && q.price === z.price)); if (both) both.name = "Breakout, support";
  const levels: Level[] = [...zones.filter(z => !(both && z.k === "breakout")), { name: "Price now", price, color: "#17181a" }].sort((a, b) => b.price - a.price);
  const time = new Date(data.asOf).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
  return (
    <section className="card summary">
      <header>
        <div><h1>{data.name}<span className={`tag ${TONE[data.state] ?? "flat"}`}>{data.state}</span></h1><div className="mute small">{data.symbol}</div></div>
        <div className="quote"><b>{rupees(price)}</b><span className={data.change >= 0 ? "up" : "dn"}>{signed(data.change)}</span><div className="mute small">{day(data.lastBar)}, {time} IST</div></div>
      </header>
      {full ? <>
        <div className="picker">
          <div role="group" aria-label="Timeframe">{FRAMES.map(([id, label]) => <button key={id} type="button" aria-pressed={tf === id} disabled={!data.cards[id]} title={data.cards[id] ? undefined : "Too little price history"} onClick={() => { setChosen(id); setPicked(null); }}>{label}</button>)}</div>
          <div role="group" aria-label="Period">{RANGES.map(([label, n]) => <button key={n} type="button" aria-pressed={months === n} disabled={!offered.includes(n)} title={offered.includes(n) ? undefined : "Too little price history"} onClick={() => setPicked(n)}>{label}</button>)}</div>
          <Menu title="Lines" label="Lines on the chart">
            {tf === "daily" && <><h3>Levels from other timeframes</h3>
              {BIGGER.filter(([id]) => data.cards[id]).map(([id, name]) => <label key={id}><input type="checkbox" checked={!off.includes(id)} onChange={() => toggle(id)} /><i className="dashed" />{name}</label>)}</>}
            <h3>Simple averages, in {UNITS[tf]}</h3>
            {lines.map(e => { const last = e.values.at(-1)!, has = Number.isFinite(last); return <label key={e.n} title={has ? undefined : "Too little price history"}><input type="checkbox" checked={has && !off.includes(String(e.n))} disabled={!has} onChange={() => toggle(String(e.n))} /><i style={{ background: e.color }} />{e.n}{has && <b>{rupees(last)}</b>}</label>; })}
          </Menu>
        </div>
        <LevelsChart bars={bars} tf={tf} levels={levels} bigger={bigger} averages={averages} />
        {shown.length > 0 && <div className="key">{shown.map(e => <span key={e.n}><i style={{ background: e.color }} />SMA {e.n}</span>)}</div>}
        <Levels cards={data.cards} price={price} />
      </> : <div className="levels">
        {levels.filter(l => l.name !== "Price now").reverse().map(l => <div key={l.name}>{l.name}<b>{rupees(l.price)}</b></div>)}
      </div>}
      {data.warnings.map(t => <p key={t} className="warn">{t}</p>)}
      {full && data.splits.length > 0 && <details><summary>Prices adjusted for splits and bonuses</summary><p>{data.splits.map(x => `${+x.factor.toFixed(3)} shares for each old one on ${day(x.d)}`).join("; ")}. Dividends are not adjusted for.</p></details>}
      {full && <details><summary>Daily Elliott reading</summary>{data.elliott.map(t => <p key={t}>{t}</p>)}</details>}
    </section>
  );
}
