"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Chart from "./Chart";
import record from "@/lib/record.json";
import type { Analysis } from "@/lib/analyze";

const f = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? "–" : x.toLocaleString("en-IN", { maximumFractionDigits: x < 100 ? 2 : 0 }));
const pct = (x: number) => `${x > 0 ? "+" : ""}${x.toFixed(1)}%`;

export default function Page() {
  const [q, setQ] = useState(""); const [hits, setHits] = useState<{ symbol: string; name: string; exchange: string }[]>([]);
  const [symbol, setSymbol] = useState(""); const [data, setData] = useState<Analysis | null>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [tf, setTf] = useState<"daily" | "weekly">("daily"); const [view, setView] = useState<"waves" | "demark">("waves");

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
  const pick = (s: string) => { setSymbol(s); setQ(""); setHits([]); history.replaceState(null, "", `?s=${s}`); load(s); };
  useEffect(() => { const s = new URLSearchParams(location.search).get("s"); if (s) { setSymbol(s); load(s); } }, [load]);
  useEffect(() => { if (!symbol) return; const t = setInterval(() => load(symbol, true), 15 * 60 * 1000); return () => clearInterval(t); }, [symbol, load]);

  const levels = useMemo(() => data ? [
    { price: data.trigger, label: "trigger", color: "#137a43" }, { price: data.support, label: "support", color: "#b3261e" },
    { price: data.targets[0], label: "target 1", color: "#2456c7" },
  ] : [], [data]);
  const x = data?.[tf];

  return (
    <main>
      <h1>Technical analysis dashboard</h1>
      <div className="mute">NSE and BSE stocks. Rule-based readings from delayed data. Not investment advice.</div>
      <form className="search" onSubmit={e => { e.preventDefault(); if (hits[0]) pick(hits[0].symbol); }}>
        <input aria-label="Search stock" placeholder="Type a company name or NSE/BSE symbol" value={q} onChange={e => setQ(e.target.value)} />
        {hits.length > 0 && <ul>{hits.map(h => <li key={h.symbol}><button type="button" onClick={() => pick(h.symbol)}><span>{h.name}</span><span className="mute">{h.symbol}</span></button></li>)}</ul>}
      </form>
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
          {data.outlook.map(t => <p key={t} style={{ marginBottom: 0 }}>{t}</p>)}
          {data.warnings.map(t => <p key={t} className="warn">{t}</p>)}
        </section>
        <section className="card">
          <div className="tabs">
            {(["daily", "weekly"] as const).map(v => <button key={v} aria-pressed={tf === v} onClick={() => setTf(v)}>{v === "daily" ? "Daily" : "Weekly"}</button>)}
            {(["waves", "demark"] as const).map(v => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{v === "waves" ? "Elliott waves" : "DeMark"}</button>)}
          </div>
          <Chart data={data.charts[tf]} view={view} levels={levels} />
          <div className="mute">Grey 20, blue 50, purple 200 period average. Lower panel: RSI (14). Levels are from the daily chart.</div>
        </section>
        <div className="two">
          <section className="card">
            <h2>Elliott wave ({tf})</h2>
            {x.counts.length === 0 && <p>No count passes the rules right now.</p>}
            {x.counts.map((c, k) => <p key={c.title}><b>{k === 0 ? "Preferred" : "Alternative"}: {c.title}.</b> Confirms beyond ₹{f(c.trigger)}, fails beyond ₹{f(c.invalidation)}, then ₹{f(c.targets[0])} / {f(c.targets[1])}. <span className="mute">{c.note}</span></p>)}
            <div className="mute">Automated counts are one interpretation. Analysts often disagree.</div>
          </section>
          <section className="card">
            <h2>Indicators</h2>
            <table><thead><tr><th></th><th>Daily</th><th>Weekly</th></tr></thead><tbody>
              {([["RSI (14)", "rsi"], ["MACD", "macd"], ["MACD signal", "macdSignal"], ["ADX", "adx"], ["Money flow (CMF)", "cmf"], ["ATR", "atr"], ["20 average", "sma20"], ["50 average", "sma50"], ["200 average", "sma200"]] as const).map(([l, k]) =>
                <tr key={k}><td>{l}</td><td>{k === "cmf" ? data.daily[k].toFixed(2) : f(data.daily[k])}</td><td>{k === "cmf" ? data.weekly[k].toFixed(2) : f(data.weekly[k])}</td></tr>)}
              <tr><td>DeMark setup</td>{[data.daily, data.weekly].map((y, i) => <td key={i}>{y.demark.buySetup ? `buy ${y.demark.buySetup}` : y.demark.sellSetup ? `sell ${y.demark.sellSetup}` : "–"}</td>)}</tr>
              <tr><td>DeMark countdown</td>{[data.daily, data.weekly].map((y, i) => <td key={i}>{y.demark.countdown ? `${y.demark.countdown.side} ${y.demark.countdown.n}/13` : "–"}</td>)}</tr>
              <tr><td>RSI divergence</td><td>{data.daily.divergence ?? "–"}</td><td>{data.weekly.divergence ?? "–"}</td></tr>
            </tbody></table>
          </section>
        </div>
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
    </main>
  );
}
