"use client";
import { useEffect, useMemo, useState } from "react";
import LevelsChart, { type Average, type CardFrame, type Level } from "./LevelsChart";
import Menu from "./Menu";
import type { Analysis } from "@/lib/analyze";
import { type Bar, emaLine, monthly, weekly } from "@/lib/engine/indicators";
import { day, rupees, signed } from "@/lib/explain";

const FRAMES: [CardFrame, string][] = [["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"]];
/** Months of prices on the chart. A new timeframe starts on its own range. */
const RANGES: [string, number][] = [["6M", 6], ["1Y", 12], ["3Y", 36], ["5Y", 60], ["10Y", 120]];
const START: Record<CardFrame, number> = { daily: 60, weekly: 60, monthly: 120 };
const back = (d: string, months: number) => { const t = new Date(d); t.setUTCMonth(t.getUTCMonth() - months); return t.toISOString().slice(0, 10); };
/** Averages of daily closes, also on weekly and monthly charts. Each has its own colour, away from the blue, green and red of the levels. */
const EMAS: [number, string][] = [[20, "#d97706"], [50, "#a02fb8"], [100, "#0097a7"], [200, "#1f2328"]];
/** What is switched off, remembered by the browser. Levels from other timeframes start off, to keep the chart clean: "weekly", "monthly" or the days of an EMA. */
const OFF = "card-lines-off";
const BIGGER = [["weekly", "Weekly"], ["monthly", "Monthly"]] as const;
const TONE: Record<string, string> = { Uptrend: "good", Downtrend: "bad" };

/** The card at the top of a stock's page. `full` adds the chart, the notes and the Elliott reading. */
export default function Summary({ data, full }: { data: Analysis; full: boolean }) {
  const [chosen, setChosen] = useState<CardFrame>("daily"), tf = full && data.plans[chosen] ? chosen : "daily";
  const { price } = data, plan = data.plans[tf]!, { targets } = plan;
  const [picked, setPicked] = useState<number | null>(null);
  // A range is offered only if the stock's history goes further back than the range before it.
  const first = data.prices[0][0], offered = RANGES.filter((_, k) => !k || first < back(data.lastBar, RANGES[k - 1][1])).map(r => r[1]);
  const months = Math.min(picked ?? START[tf], offered.at(-1)!);
  const [off, setOff] = useState<string[]>(["weekly", "monthly"]);
  useEffect(() => { try { const saved = JSON.parse(localStorage.getItem(OFF) ?? "null"); if (Array.isArray(saved)) setOff(saved); } catch { /* storage can be blocked or hold something else */ } }, []);
  const toggle = (id: string) => { const next = off.includes(id) ? off.filter(x => x !== id) : [...off, id]; setOff(next); try { localStorage.setItem(OFF, JSON.stringify(next)); } catch { /* the choice still applies to this visit */ } };
  const emas = useMemo(() => { const closes = data.prices.map(p => p[4]); return EMAS.map(([n, color]) => ({ n, color, daily: emaLine(closes, n) })); }, [data]);
  const { bars, ends } = useMemo(() => {
    const all: Bar[] = data.prices.map(([d, o, h, l, c]) => ({ d, o, h, l, c, v: 0 })), from = back(data.lastBar, months);
    const set = tf === "daily" ? all : tf === "weekly" ? weekly(all) : monthly(all), start = Math.max(0, set.findIndex(b => b.d >= from));
    // The last day inside each bar, where the daily averages are read.
    let k = 0; const ends = set.map((_, i) => { while (k + 1 < all.length && (i + 1 === set.length || all[k + 1].d < set[i + 1].d)) k++; return k; });
    return { bars: set.slice(start), ends: ends.slice(start) };
  }, [data, tf, months]);
  const shown = emas.filter(e => !off.includes(String(e.n)) && Number.isFinite(e.daily.at(-1)!));
  const averages: Average[] = shown.map(e => ({ color: e.color, values: ends.map(k => e.daily[k]) }));
  // On the daily view, the levels of the weekly and monthly views. Equal ones share a line.
  const bigger: { label: string; price: number; color: string }[] = [];
  for (const [id, name] of BIGGER) for (const [what, color] of [["confirmation", "#137a43"], ["support", "#b3261e"]] as const) {
    const p = data.plans[id]; if (tf !== "daily" || !p || off.includes(id)) continue;
    const at = what === "support" ? p.support : p.trigger, same = bigger.find(b => b.price === at && b.color === color);
    if (same) same.label = `Weekly and monthly ${what}`; else bigger.push({ label: `${name} ${what}`, price: at, color });
  }
  const levels: Level[] = [
    { name: "Target 2", price: targets[1], color: "#2456c7" }, { name: "Target 1", price: targets[0], color: "#2456c7" }, { name: "Confirmation", price: plan.trigger, color: "#137a43" },
    { name: "Price now", price, color: "#17181a" }, { name: "Primary support", price: plan.support, color: "#b3261e" },
    ...(plan.major != null ? [{ name: "Major support", price: plan.major, color: "#b3261e" }] : []),
  ].sort((a, b) => b.price - a.price); // price can sit past a level until the day, week or month closes
  const ratio = `${plan.rr.toFixed(1)} / ${plan.rr2.toFixed(1)}`, ratioHelp = "Entry at the confirmation level, stop just under support, or one normal movement under confirmation (half on monthly) if support is closer than that";
  const time = new Date(data.asOf).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
  return (
    <section className="card summary">
      <header>
        <div><h1>{data.name}<span className={`tag ${TONE[data.state] ?? "flat"}`}>{data.state}</span></h1><div className="mute small">{data.symbol}</div></div>
        <div className="quote"><b>{rupees(price)}</b><span className={data.change >= 0 ? "up" : "dn"}>{signed(data.change)}</span><div className="mute small">{day(data.lastBar)}, {time} IST</div></div>
      </header>
      {full ? <>
        <div className="picker">
          <div role="group" aria-label="Timeframe">{FRAMES.map(([id, label]) => <button key={id} type="button" aria-pressed={tf === id} disabled={!data.plans[id]} title={data.plans[id] ? undefined : "Too little price history"} onClick={() => { setChosen(id); setPicked(null); }}>{label}</button>)}</div>
          <div role="group" aria-label="Period">{RANGES.map(([label, n]) => <button key={n} type="button" aria-pressed={months === n} disabled={!offered.includes(n)} title={offered.includes(n) ? undefined : "Too little price history"} onClick={() => setPicked(n)}>{label}</button>)}</div>
          <Menu title="Lines" label="Lines on the chart">
            {tf === "daily" && <><h3>Levels from other timeframes</h3>
              {BIGGER.filter(([id]) => data.plans[id]).map(([id, name]) => <label key={id}><input type="checkbox" checked={!off.includes(id)} onChange={() => toggle(id)} /><i className="dashed" />{name}</label>)}</>}
            <h3>EMA of daily closes</h3>
            {emas.map(e => { const last = e.daily.at(-1)!, has = Number.isFinite(last); return <label key={e.n} title={has ? undefined : "Too little price history"}><input type="checkbox" checked={has && !off.includes(String(e.n))} disabled={!has} onChange={() => toggle(String(e.n))} /><i style={{ background: e.color }} />{e.n} days{has && <b>{rupees(last)}</b>}</label>; })}
          </Menu>
        </div>
        <LevelsChart bars={bars} tf={tf} levels={levels} bigger={bigger} averages={averages} />
        {shown.length > 0 && <div className="key">{shown.map(e => <span key={e.n}><i style={{ background: e.color }} />EMA {e.n}</span>)}</div>}
        <table className="ladder">
          <tbody>{levels.map(l => <tr key={l.name} className={l.name === "Price now" ? "now" : undefined}><th scope="row">{l.name}</th><td><b>{rupees(l.price)}</b></td><td className="mute">{l.name === "Price now" ? "" : signed((l.price / price - 1) * 100)}</td></tr>)}</tbody>
        </table>
        <div className="facts">{plan.notes.map(n => <div key={n.title}><h2>{n.title}</h2><p>{n.text}</p></div>)}<div title={ratioHelp}><h2>Reward to risk, target 1 / 2</h2><p><b>{ratio}</b></p></div></div>
      </> : <div className="levels">
        {levels.filter(l => l.name !== "Price now").reverse().map(l => <div key={l.name}>{l.name}<b>{rupees(l.price)}</b></div>)}
        <div title={ratioHelp}>Reward to risk<b>{ratio}</b></div>
      </div>}
      {data.warnings.map(t => <p key={t} className="warn">{t}</p>)}
      {full && <details><summary>Daily Elliott reading</summary>{data.elliott.map(t => <p key={t}>{t}</p>)}</details>}
    </section>
  );
}
