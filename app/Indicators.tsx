import type { Cell, Direction, Panel, Row } from "@/lib/panel";

const TONE: Record<Direction, string> = { Up: "good", Down: "bad", Mixed: "caution", Neutral: "flat", "No data": "flat" };

function Spark({ data }: { data: number[] }) {
  if (data.length < 2) return null;
  const lo = Math.min(...data), span = Math.max(...data) - lo || 1, W = 72, H = 22;
  const at = (v: number, i: number) => [2 + (i / (data.length - 1)) * (W - 5), H - 3 - ((v - lo) / span) * (H - 6)] as const;
  const [x, y] = at(data[data.length - 1], data.length - 1);
  return <svg className="spark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
    <polyline points={data.map((v, i) => at(v, i).map(n => n.toFixed(1)).join(",")).join(" ")} /><circle cx={x} cy={y} r="2" />
  </svg>;
}
function Rank({ rank }: { rank: number }) {
  const odd = rank >= 90 ? "Unusually high" : rank <= 10 ? "Unusually low" : null;
  return <div className="rank"><span className="track" aria-hidden="true"><i style={{ left: `${rank}%` }} /></span><span>{odd ? <b>{odd}</b> : `Above ${rank}% of past`}</span></div>;
}
function Reading({ cell, label, span }: { cell: Cell; label: string; span?: boolean }) {
  return <td className="reading" colSpan={span ? 2 : 1}>
    <span className="tf">{label}</span>
    <div className="line"><b>{cell.value}</b><span className={`tag ${cell.tone}`}>{cell.tag}</span></div>
    {cell.detail && <div className="mute small">{cell.detail}</div>}
    <Spark data={cell.spark} />
    {cell.rank != null && <Rank rank={cell.rank} />}
  </td>;
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
function Meaning({ row: { daily, weekly } }: { row: Row }) {
  if (!weekly) return <>{daily.note}</>;
  if (daily.note === weekly.note) return <>{daily.tag !== "No data" && <span className="mute">Both: </span>}{cap(daily.note)}</>;
  return <><div><span className="mute">Daily:</span> {cap(daily.note)}</div><div><span className="mute">Weekly:</span> {cap(weekly.note)}</div></>;
}
/** Daily against weekly for trend, momentum and money flow. Also shown on the Chart tab. */
function Compare({ panel }: { panel: Panel }) {
  return (
    <div className="compare">
      {panel.compare.map(c => <div key={c.name}>
        <div className="line"><b>{c.name}</b><span className={c.verdict === "Conflict" ? "verdict clash" : "verdict"}>{c.verdict}</span></div>
        <div className="line"><span className="mute">Daily</span><span className={`tag ${TONE[c.daily]}`}>{c.daily}</span><span className="mute">Weekly</span><span className={`tag ${TONE[c.weekly]}`}>{c.weekly}</span></div>
        <div className="mute small">From {c.basis}</div>
      </div>)}
    </div>
  );
}
/** The short version for the Chart tab. */
export function Glance({ panel, onOpen }: { panel: Panel; onOpen: () => void }) {
  return (
    <section className="card">
      <div className="line" style={{ marginBottom: 10 }}><h2 style={{ margin: 0 }}>Indicators at a glance</h2><button type="button" className="more" onClick={onOpen}>See all indicators</button></div>
      <Compare panel={panel} />
    </section>
  );
}
export default function Indicators({ panel }: { panel: Panel }) {
  return (
    <section className="card">
      <h2>Indicators</h2>
      <Compare panel={panel} />
      {panel.standouts.length > 0 && <><h3>What stands out</h3><ul className="standouts">{panel.standouts.map(s => <li key={s}>{s}</li>)}</ul></>}
      <table className="indicators">
        <thead><tr><th>Indicator</th><th>Daily</th><th>Weekly</th><th>What it means</th></tr></thead>
        {panel.groups.map(g => <tbody key={g.title}>
          <tr className="group"><th colSpan={4} scope="rowgroup">{g.title}</th></tr>
          {g.rows.map(r => <tr key={r.label}>
            <th scope="row">{r.label}</th>
            <Reading cell={r.daily} label={r.weekly ? "Daily" : "Past year"} span={!r.weekly} />
            {r.weekly && <Reading cell={r.weekly} label="Weekly" />}
            <td className="meaning"><Meaning row={r} /></td>
          </tr>)}
        </tbody>)}
      </table>
      <p className="mute small">
        The slider shows where a reading sits among this stock&apos;s own past readings: 2 years for daily, 5 years for weekly. Trend lines cover about 3 months for daily and a year for weekly.
        {panel.notes.map(n => ` ${n}`)} These readings describe the chart. They are not a buy or sell score, and most have not been backtested.
      </p>
    </section>
  );
}
