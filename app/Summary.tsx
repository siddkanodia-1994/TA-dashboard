"use client";
import { useMemo, useState } from "react";
import LevelsChart, { type CardFrame, type Level } from "./LevelsChart";
import type { Analysis } from "@/lib/analyze";
import { type Bar, monthly, weekly } from "@/lib/engine/indicators";
import { day, rupees, signed } from "@/lib/explain";

const FRAMES: [CardFrame, string][] = [["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"]];
/** Months of prices on the chart. A new timeframe starts on its own range. */
const RANGES: [string, number][] = [["6M", 6], ["1Y", 12], ["3Y", 36], ["5Y", 60], ["10Y", 120]];
const START: Record<CardFrame, number> = { daily: 60, weekly: 60, monthly: 120 };
const back = (d: string, months: number) => { const t = new Date(d); t.setUTCMonth(t.getUTCMonth() - months); return t.toISOString().slice(0, 10); };
const TONE: Record<string, string> = { Uptrend: "good", Downtrend: "bad" };

/** The card at the top of a stock's page. `full` adds the chart, the notes and the Elliott reading. */
export default function Summary({ data, full }: { data: Analysis; full: boolean }) {
  const [chosen, setChosen] = useState<CardFrame>("daily"), tf = full && data.plans[chosen] ? chosen : "daily";
  const { price } = data, plan = data.plans[tf]!, { targets } = plan;
  const [picked, setPicked] = useState<number | null>(null);
  // A range is offered only if the stock's history goes further back than the range before it.
  const first = data.prices[0][0], offered = RANGES.filter((_, k) => !k || first < back(data.lastBar, RANGES[k - 1][1])).map(r => r[1]);
  const months = Math.min(picked ?? START[tf], offered.at(-1)!);
  const bars = useMemo(() => {
    const all: Bar[] = data.prices.map(([d, o, h, l, c]) => ({ d, o, h, l, c, v: 0 })), from = back(data.lastBar, months);
    return (tf === "daily" ? all : tf === "weekly" ? weekly(all) : monthly(all)).filter(b => b.d >= from);
  }, [data, tf, months]);
  const levels: Level[] = [
    { name: "Target 2", price: targets[1], color: "#2456c7" }, { name: "Target 1", price: targets[0], color: "#2456c7" }, { name: "Confirmation", price: plan.trigger, color: "#137a43" },
    { name: "Price now", price, color: "#17181a" }, { name: "Support", price: plan.support, color: "#b3261e" },
  ];
  const ratio = `${plan.rr.toFixed(1)} / ${plan.rr2.toFixed(1)}`, ratioHelp = "Entry at the confirmation level, stop just under support";
  const time = new Date(data.asOf).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
  return (
    <section className="card summary">
      <header>
        <div><h1>{data.name}<span className={`tag ${TONE[data.state] ?? "flat"}`}>{data.state}</span></h1><div className="mute small">{data.symbol}</div></div>
        <div className="quote"><b>{rupees(price)}</b><span className={data.change >= 0 ? "up" : "dn"}>{signed(data.change)}</span><div className="mute small">{day(data.lastBar)}, {time} IST</div></div>
      </header>
      {full ? <>
        <div className="overview">
          <div className="history">
            <div className="pickers">
              <div className="segments" role="group" aria-label="Timeframe">{FRAMES.map(([id, label]) => <button key={id} type="button" aria-pressed={tf === id} disabled={!data.plans[id]} title={data.plans[id] ? undefined : "Too little price history"} onClick={() => { setChosen(id); setPicked(null); }}>{label}</button>)}</div>
              <div className="segments" role="group" aria-label="Period">{RANGES.map(([label, n]) => <button key={n} type="button" aria-pressed={months === n} disabled={!offered.includes(n)} title={offered.includes(n) ? undefined : "Too little price history"} onClick={() => setPicked(n)}>{label}</button>)}</div>
            </div>
            <LevelsChart bars={bars} tf={tf} levels={levels} />
          </div>
          <div>
            <table className="ladder">
              <thead><tr><th>Level</th><th>Price</th><th>From now</th></tr></thead>
              <tbody>{levels.map(l => <tr key={l.name} className={l.name === "Price now" ? "now" : undefined}><th scope="row"><i style={{ background: l.color }} />{l.name}</th><td><b>{rupees(l.price)}</b></td><td className="mute">{l.name === "Price now" ? "" : signed((l.price / price - 1) * 100)}</td></tr>)}</tbody>
            </table>
            <div className="ratio" title={ratioHelp}><span className="mute">Reward to risk, target 1 / 2</span><b>{ratio}</b></div>
          </div>
        </div>
        <div className="three">{plan.notes.map(n => <div key={n.title}><h2>{n.title}</h2><p>{n.text}</p></div>)}</div>
      </> : <div className="levels">
        {levels.filter(l => l.name !== "Price now").reverse().map(l => <div key={l.name}>{l.name}<b>{rupees(l.price)}</b></div>)}
        <div title={ratioHelp}>Reward to risk<b>{ratio}</b></div>
      </div>}
      {data.warnings.map(t => <p key={t} className="warn">{t}</p>)}
      {full && <details><summary>Daily Elliott reading</summary>{data.elliott.map(t => <p key={t}>{t}</p>)}</details>}
    </section>
  );
}
