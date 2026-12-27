import LevelsChart, { type Level } from "./LevelsChart";
import type { Analysis } from "@/lib/analyze";
import { day, rupees, signed } from "@/lib/explain";

const TONE: Record<string, string> = { Uptrend: "good", Downtrend: "bad" };

/** The card at the top of a stock's page. `full` adds the chart, the notes and the Elliott reading. */
export default function Summary({ data, full }: { data: Analysis; full: boolean }) {
  const { price, targets } = data;
  const levels: Level[] = [
    { name: "Target 2", price: targets[1], color: "#2456c7" }, { name: "Target 1", price: targets[0], color: "#2456c7" }, { name: "Confirmation", price: data.trigger, color: "#137a43" },
    { name: "Price now", price, color: "#17181a" }, { name: "Support", price: data.support, color: "#b3261e" },
  ];
  const ratio = `${data.rr.toFixed(1)} / ${data.rr2.toFixed(1)}`, ratioHelp = "Entry at the confirmation level, stop just under support";
  const time = new Date(data.asOf).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
  return (
    <section className="card summary">
      <header>
        <div><h1>{data.name}<span className={`tag ${TONE[data.state] ?? "flat"}`}>{data.state}</span></h1><div className="mute small">{data.symbol}</div></div>
        <div className="quote"><b>{rupees(price)}</b><span className={data.change >= 0 ? "up" : "dn"}>{signed(data.change)}</span><div className="mute small">{day(data.lastBar)}, {time} IST</div></div>
      </header>
      {full ? <>
        <div className="overview">
          <LevelsChart bars={data.charts.daily.bars} levels={levels} />
          <div>
            <table className="ladder">
              <thead><tr><th>Level</th><th>Price</th><th>From now</th></tr></thead>
              <tbody>{levels.map(l => <tr key={l.name} className={l.name === "Price now" ? "now" : undefined}><th scope="row"><i style={{ background: l.color }} />{l.name}</th><td><b>{rupees(l.price)}</b></td><td className="mute">{l.name === "Price now" ? "" : signed((l.price / price - 1) * 100)}</td></tr>)}</tbody>
            </table>
            <div className="ratio" title={ratioHelp}><span className="mute">Reward to risk, target 1 / 2</span><b>{ratio}</b></div>
          </div>
        </div>
        <div className="three">{data.notes.map(n => <div key={n.title}><h2>{n.title}</h2><p>{n.text}</p></div>)}</div>
      </> : <div className="levels">
        {levels.filter(l => l.name !== "Price now").reverse().map(l => <div key={l.name}>{l.name}<b>{rupees(l.price)}</b></div>)}
        <div title={ratioHelp}>Reward to risk<b>{ratio}</b></div>
      </div>}
      {data.warnings.map(t => <p key={t} className="warn">{t}</p>)}
      {full && <details><summary>Daily Elliott reading</summary>{data.elliott.map(t => <p key={t}>{t}</p>)}</details>}
    </section>
  );
}
