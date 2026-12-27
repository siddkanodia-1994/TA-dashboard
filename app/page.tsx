"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Chart, { View } from "./Chart";
import Indicators, { Glance } from "./Indicators";
import { TABS, Tab, toTab } from "./tabs";
import record from "@/lib/record.json";
import type { Analysis } from "@/lib/analyze";
import { day, type Section } from "@/lib/explain";

const f = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? "–" : x.toLocaleString("en-IN", { maximumFractionDigits: x < 100 ? 2 : 0 }));
const pct = (x: number) => `${x > 0 ? "+" : ""}${x.toFixed(1)}%`;

const VIEWS = [["waves", "Elliott waves"], ["demark", "DeMark"], ["patterns", "Patterns"], ["rsi", "RSI"]] as const;
const Sections = ({ items }: { items: Section[] }) => <dl className="explain">{items.map(s => <div key={s.title}><dt>{s.title}</dt><dd>{s.text}</dd></div>)}</dl>;

export default function Page() {
  const [q, setQ] = useState(""); const [hits, setHits] = useState<{ symbol: string; name: string; exchange: string }[]>([]);
  const [symbol, setSymbol] = useState(""); const [data, setData] = useState<Analysis | null>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [tf, setTf] = useState<"daily" | "weekly">("daily"); const [view, setView] = useState<View>("waves");
  const [tab, setTab] = useState<Tab>("chart");
  const [chosen, setChosen] = useState(""); const [chosenRsi, setChosenRsi] = useState("");

  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    const c = new AbortController();
    const t = setTimeout(() => fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: c.signal }).then(r => r.json()).then(j => setHits(Array.isArray(j) ? j : [])).catch(() => {}), 250);
    return () => { clearTimeout(t); c.abort(); };
  }, [q]);

  const load = useCallback(async (s: string, quiet = false) => {
    if (!quiet) { setBusy(true); setData(null); }
    setErr("");
    try {
      const j = await (await fetch(`/api/analyze?symbol=${encodeURIComponent(s)}`)).json();
      if (j.error) throw new Error(j.error);
      setData(j);
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not load"); }
    setBusy(false);
  }, []);
  const pick = (s: string) => { setSymbol(s); setChosen(""); setChosenRsi(""); setQ(""); setHits([]); load(s); };
  const open = (t: Tab) => { setTab(t); window.scrollTo(0, 0); };
  useEffect(() => { const u = new URLSearchParams(location.search), s = u.get("s"); setTab(toTab(u.get("tab"))); if (s) { setSymbol(s); load(s); } }, [load]);
  useEffect(() => { if (!symbol) return; const t = setInterval(() => load(symbol, true), 15 * 60 * 1000); return () => clearInterval(t); }, [symbol, load]);

  // Keeps the address in step with the stock and tab. The first run is skipped, because the address has not been read yet.
  const started = useRef(false);
  useEffect(() => {
    if (!started.current) { started.current = true; return; }
    const u = new URLSearchParams(); if (symbol) u.set("s", symbol); if (tab !== "chart") u.set("tab", tab);
    history.replaceState(null, "", u.size ? `?${u}` : location.pathname);
  }, [symbol, tab]);

  const patterns = data?.views[tf].patterns ?? [], key = (p: { name: string; stage: string }) => `${p.name}|${p.stage}`;
  const pattern = patterns.find(p => key(p) === chosen) ?? patterns[0] ?? null;
  const study = data?.views[tf].rsi ?? null, divergence = study?.list.find(d => d.key === chosenRsi) ?? study?.list[0] ?? null;
  const levels = useMemo(() => !data ? [] : view === "patterns" && pattern ? [
    { price: pattern.level, label: pattern.side === "up" ? "breakout" : "breakdown", color: pattern.side === "up" ? "#137a43" : "#b3261e" }, { price: pattern.stop, label: "stop", color: "#8a5a00" },
    ...pattern.targets.map((t, k) => ({ price: t, label: `target ${k + 1} (${k === 0 && pattern.hit1 ? "reached" : pct(pattern.upside[k])})`, color: "#2456c7" })),
  ] : view === "rsi" && divergence ? !divergence.live ? [] : [
    { price: divergence.trigger, label: "RSI trigger", color: divergence.side === "up" ? "#137a43" : "#b3261e" }, { price: divergence.stop, label: "stop", color: "#8a5a00" },
    ...divergence.targets.map((t, k) => ({ price: t, label: `target ${k + 1} (${k === 0 && divergence.hit1 ? "reached" : pct(divergence.upside[k])})`, color: "#2456c7" })),
  ] : [
    { price: data.trigger, label: "trigger", color: "#137a43" }, { price: data.support, label: "support", color: "#b3261e" },
    { price: data.targets[0], label: "target 1", color: "#2456c7" },
  ], [data, view, pattern, divergence]);
  const x = data?.[tf];

  return (
    <main>
      <h1>Technical analysis dashboard</h1>
      <div className="mute">NSE and BSE stocks. Rule-based readings from delayed data. Not investment advice.</div>
      <form className="search" onSubmit={e => { e.preventDefault(); if (hits[0]) pick(hits[0].symbol); }}>
        <input aria-label="Search stock" placeholder="Type a company name or NSE/BSE symbol" value={q} onChange={e => setQ(e.target.value)} />
        {hits.length > 0 && <ul>{hits.map(h => <li key={h.symbol}><button type="button" onClick={() => pick(h.symbol)}><span>{h.name}</span><span className="mute">{h.symbol}</span></button></li>)}</ul>}
      </form>
      <nav className="pagetabs" aria-label="Sections">
        {TABS.map(([id, label]) => <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => open(id)}>{label}</button>)}
      </nav>
      {!symbol && <div className="card">Search for a stock above to see its {tab === "indicators" ? "indicators" : "chart, levels and signals"}.</div>}
      {busy && <div className="card">Loading {symbol}…</div>}
      {err && <div className="card dn">{err}</div>}
      {data && x && <>
        <section className="card">
          <h1>{data.name} <span className="mute" style={{ fontSize: 14 }}>{data.symbol}</span></h1>
          <div><b style={{ fontSize: 20 }}>₹{f(data.price)}</b> <span className={data.change >= 0 ? "up" : "dn"}>{pct(data.change)}</span> <span className="mute">· last bar {data.lastBar} · feed time {new Date(data.asOf).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</span></div>
          <div className="levels">
            <div>State<b className={data.state === "Uptrend" ? "up" : data.state === "Downtrend" ? "dn" : ""}>{data.state}</b></div>
            <div>Confirmation above<b>₹{f(data.trigger)}</b></div>
            <div>Support / view fails<b>₹{f(data.support)}</b></div>
            <div>Targets if confirmed<b>₹{f(data.targets[0])} / {f(data.targets[1])}</b></div>
            <div>Reward : risk now<b>{data.rr.toFixed(1)}</b></div>
          </div>
          {tab === "chart" && data.outlook.map(t => <p key={t} style={{ marginBottom: 0 }}>{t}</p>)}
          {data.warnings.map(t => <p key={t} className="warn">{t}</p>)}
        </section>
        {tab === "indicators" && <Indicators panel={data.panel} />}
        {tab === "chart" && <>
        <section className="card">
          <div className="tabs">
            {(["daily", "weekly"] as const).map(v => <button key={v} aria-pressed={tf === v} onClick={() => setTf(v)}>{v === "daily" ? "Daily" : "Weekly"}</button>)}
            {VIEWS.map(([v, label]) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{label}</button>)}
          </div>
          <Chart data={data.charts[tf]} view={view} pattern={pattern} divergence={divergence} trendline={data.views[tf].rsi.trendline} levels={levels} />
          <div className="mute">Grey 20, blue 50, purple 200 period average. Lower panel: RSI (14). {view === "patterns" && pattern ? "Levels belong to the pattern drawn." : view === "rsi" && divergence ? `${divergence.live ? "Levels belong to the divergence drawn." : "This divergence has ended, so its levels are not drawn."}${study?.trendline.length ? " Dashed blue line: RSI trendline." : ""}` : "Levels are from the daily chart."}</div>
        </section>
        <div className="two">
          <section className="card">
            {view === "waves" && <>
              <h2>Elliott wave ({tf})</h2>
              {data.views[tf].waves.length === 0 && <p>No count passes the rules right now.</p>}
              {data.views[tf].waves.map(c => <div key={c.heading}><h3>{c.heading}</h3><Sections items={c.sections} /></div>)}
              <div className="mute">Automated counts are one interpretation. Analysts often disagree.</div>
            </>}
            {view === "demark" && <><h2>DeMark ({tf})</h2><Sections items={data.views[tf].demark} /></>}
            {view === "patterns" && <>
              <h2>Chart patterns ({tf})</h2>
              {!pattern && <p>No pattern is forming, and no breakout from the last 60 {tf === "daily" ? "trading days" : "weeks"} is still open. The general levels are drawn instead.</p>}
              {patterns.length > 1 && <div className="tabs">{patterns.map(p => <button key={key(p)} aria-pressed={p === pattern} onClick={() => setChosen(key(p))}>{p.name} <span className={p.side === "up" ? "up" : "dn"}>{p.stage}</span></button>)}</div>}
              {pattern && <><h3>{pattern.name}, {pattern.side === "up" ? "bullish" : "bearish"} ({pattern.stage})</h3><Sections items={pattern.explain} /></>}
              <div className="mute">Patterns are found by fixed rules, so they can differ from what an analyst would draw.</div>
            </>}
            {view === "rsi" && study && <>
              <h2>RSI divergence ({tf})</h2>
              {!divergence && <p>No divergence in the last 120 {tf === "daily" ? "trading days" : "weeks"}. The general levels are drawn instead.</p>}
              {study.list.length > 1 && <div className="tabs">{study.list.map(d => <button key={d.key} aria-pressed={d === divergence} onClick={() => setChosenRsi(d.key)}>{d.kind}, {day(d.date)} <span className={!d.live ? "mute" : d.side === "up" ? "up" : "dn"}>{d.stage}</span></button>)}</div>}
              {divergence && <><h3>{divergence.kind} divergence ({divergence.stage})</h3><Sections items={divergence.explain} /></>}
              <h2 style={{ marginTop: 18 }}>RSI analysis ({tf})</h2>
              <Sections items={study.sections} />
              <h3>Other RSI signals, last 60 {tf === "daily" ? "trading days" : "weeks"}</h3>
              {study.events.length === 0 ? <p>None.</p> :
                <table><thead><tr><th>Signal</th><th>Date</th><th>Record</th></tr></thead><tbody>
                  {study.events.map(e => <tr key={e.name + e.date}><td className={e.side === "up" ? "up" : e.side === "down" ? "dn" : ""}>{e.name}</td><td style={{ whiteSpace: "nowrap" }}>{day(e.date)}</td><td>{e.record}</td></tr>)}
                </tbody></table>}
              <div className="mute">RSI uses 14 periods and closing prices. A divergence compares two swings, each standing out from 5 bars on both sides, with RSI at least 3 points apart. The latest bar can change until the market closes.</div>
            </>}
          </section>
        </div>
        <Glance panel={data.panel} onOpen={() => open("indicators")} />
        <section className="card">
          <h2>Patterns and signals, last 15 trading days</h2>
          {data.forming.map(p => <p key={p.name}><b>{p.name} forming</b> at ₹{f(p.level)}. <span className="mute">{p.note}</span></p>)}
          {data.recent.length === 0 ? <p>No signal has triggered.</p> :
            <table><thead><tr><th>Signal</th><th>Date</th><th>Record across the test universe</th></tr></thead><tbody>
              {data.recent.map((s: any) => <tr key={s.name + s.date}><td className={s.bearish ? "dn" : "up"}>{s.name}</td><td>{s.date}</td><td>
                {!s.record ? "Not tested" : s.bearish ? `${s.record.n} cases; next 60 days ${pct(s.record.excess60)} vs average stock` : `${s.record.n} cases; ${s.record.win}% winners; average ${pct(s.record.avg)} per trade`}
              </td></tr>)}
            </tbody></table>}
        </section>
        <section className="card">
          <h2>How buy signals did on this stock (up to 10 years)</h2>
          {data.history.length === 0 ? <p>Not enough history.</p> :
            <table><thead><tr><th>Signal</th><th>Cases</th><th>Winners</th><th>Average per trade</th><th>All stocks: average</th></tr></thead><tbody>
              {data.history.map(h => <tr key={h.name}><td>{h.name}</td><td>{h.n}{h.n < 10 && <span className="mute"> (too few)</span>}</td><td>{h.win.toFixed(0)}%</td><td className={h.avg >= 0 ? "up" : "dn"}>{pct(h.avg)}</td><td>{pct((record.buy as any)[h.name]?.avg ?? 0)}</td></tr>)}
            </tbody></table>}
          <div className="mute">Buy at next open, stop at the signal low, target twice the risk, exit after 60 days, 0.3% cost. A random entry across all stocks averaged {pct(record.buy["Random day (benchmark)"].avg)}. Past results do not predict future ones.</div>
        </section>
        </>}
      </>}
    </main>
  );
}
