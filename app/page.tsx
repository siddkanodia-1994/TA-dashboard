"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Chart, { View } from "./Chart";
import Indicators from "./Indicators";
import LevelsLedger from "./LevelsLedger";
import Score from "./Score";
import Wave3 from "./Wave3";
import { TABS, Tab, toTab } from "./tabs";
import LookBackMenu from "./LookBackMenu";
import Menu from "./Menu";
import TurnSizes from "./TurnSizes";
import record from "@/lib/record.json";
import type { Analysis } from "@/lib/analyze";
import { day, type Section } from "@/lib/explain";
import { FIXED, percent } from "@/lib/turn-sizes";
import { fullDaily } from "@/lib/full-chart";
import { lookText, writeLook, type LookBack } from "@/lib/look-back";
import Height from "./Height";
import { FIRST_VIEW, readView, writeView, type SavedView } from "@/lib/saved-view";
import { barsIn, BELOW, drawnZones, EMAS, fillHeight, HEIGHT, levelsChart, offered, planLines, RANGES, startRange, type LevelsFrame, tallPixels } from "@/lib/levels-chart";

const f = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? "–" : x.toLocaleString("en-IN", { maximumFractionDigits: x < 100 ? 2 : 0 }));
const COLOURS = "orange is resistance, teal is support, grey is a zone price is in now. A dot marks each turn, and ×3 means three turns.", BANDS = ` Shaded bands: ${COLOURS}`, SINGLES = ` Each line is the average price of the turns in one band: ${COLOURS}`;
const pct = (x: number) => `${x > 0 ? "+" : ""}${x.toFixed(1)}%`;

const Sections = ({ items }: { items: Section[] }) => <dl className="explain">{items.map(s => <div key={s.title}><dt>{s.title}</dt><dd>{s.text}</dd></div>)}</dl>;

/** One shared list, because a new one on each render would redraw the chart. */
const NO_LINE: Analysis["views"]["daily"]["rsi"]["trendline"] = [];
/** Where the browser keeps the view that "Save view" stores. */
const VIEW = "levels-view";
/** Until 30 Dec 2026 three switches were remembered one by one. They still count until a view is saved. */
function storedView(): [view: SavedView, saved: boolean] {
  try {
    const text = localStorage.getItem(VIEW); if (text) return [readView(text), true];
    return [readView(JSON.stringify({ look: localStorage.getItem("band-look-back"), off: JSON.parse(localStorage.getItem("card-lines-off") ?? "null"), single: localStorage.getItem("band-single-line") !== "0" })), false];
  } catch { return [FIRST_VIEW, false]; /* storage can be blocked */ }
}
type Seen = { symbol: string; price: number; change: number; day: string };
const RECENT = "recent-stocks", RAIL = "menu-rail", short = (s: string) => s.replace(/\.(NS|BO)$/, "").replace(/^\^/, "");
/** One line drawing for each section of the menu. */
const ICONS: Record<Tab, string> = { levels: "M4 6h16M4 12h10M4 18h16", waves: "M3 18l4-8 3 4 5-10 3 6 3-3", demark: "M9 4L7 20M17 4l-2 16M4 9h17M3 15h17", patterns: "M3 19L12 5l9 14z", rsi: "M3 12h4l3-7 4 14 3-7h4", indicators: "M5 20V10M12 20V4M19 20v-7", signals: "M6 17V11a6 6 0 0112 0v6l2 2H4zM10 21h4", wave3: "M4 5h16M4 10h16M4 15h16M4 20h10", score: "M4 12l5 5L20 6" };
export default function Page() {
  const [q, setQ] = useState(""); const [hits, setHits] = useState<{ symbol: string; name: string; exchange: string }[]>([]);
  const [note, setNote] = useState(""); const [symbol, setSymbol] = useState(""); const [data, setData] = useState<Analysis | null>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [tf, setTf] = useState<"daily" | "weekly">("daily"); const [levelsTf, setLevelsTf] = useState<LevelsFrame>("daily"), [picked, setPicked] = useState<SavedView["months"]>({}), [phone, setPhone] = useState(false), [off, setOff] = useState(FIRST_VIEW.off); const [degree, setDegree] = useState<"big" | "recent">("big");
  const [tab, setTab] = useState<Tab>("levels"), view: View = tab === "demark" || tab === "patterns" || tab === "rsi" ? tab : "waves"; const [rail, setRail] = useState(false); const [seen, setSeen] = useState<Seen[]>([]);
  const [chosen, setChosen] = useState(""); const [chosenRsi, setChosenRsi] = useState(""); const [bands, setBands] = useState(true), [single, setSingle] = useState(true), [fourth, setFourth] = useState(false), [log, setLog] = useState(true), [tall, setTall] = useState(FIRST_VIEW.tall);

  useEffect(() => {
    setNote(""); if (q.trim().length < 2) { setHits([]); return; }
    const c = new AbortController();
    const t = setTimeout(() => fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: c.signal }).then(r => r.json()).then(j => { const found = Array.isArray(j) ? j : []; setHits(found); setNote(found.length ? "" : j.error ? "Search is not working right now. Please try again." : "No NSE or BSE match."); }).catch(() => { if (!c.signal.aborted) setNote("Search is not working right now. Please try again."); }), 250);
    return () => { clearTimeout(t); c.abort(); };
  }, [q]);

  const [look, setLook] = useState<LookBack>(FIRST_VIEW.look), wanted = useRef(writeLook(FIRST_VIEW.look));
  const asked = useRef(0);
  const load = useCallback(async (s: string, quiet = false) => {
    const turn = ++asked.current; // Only the latest request may change the page, or a slow answer would show the wrong stock.
    if (!quiet) { setBusy(true); setData(null); setErr(""); }
    try {
      // The browser's own copy can be as old as the refresh interval, so every load asks for the current price.
      const j = await fetch(`/api/analyze?symbol=${encodeURIComponent(s)}&look=${wanted.current}`, { cache: "no-store" }).then(r => r.json()).catch(() => ({ error: "The dashboard could not be reached. Please try again." }));
      if (turn !== asked.current) return;
      if (j.error) throw new Error(j.error);
      setData(j); setErr("");
    } catch (e) { const why = e instanceof Error ? e.message : "Could not load"; setErr(quiet ? `The latest refresh failed, so older prices are shown. ${why}` : why); }
    setBusy(false);
  }, []);
  const pick = (s: string) => { setSymbol(s); setChosen(""); setChosenRsi(""); setQ(""); setHits([]); if (!stock) setTab("levels"); load(s); };
  const open = (t: Tab) => { setTab(t); window.scrollTo(0, 0); };
  const pickLook = (l: LookBack) => { setLook(l); wanted.current = writeLook(l); if (symbol) load(symbol, true); };
  // The saved view is read before the first stock loads, because its look-back is sent with the request.
  const [kept, setKept] = useState(""), [unsaved, setUnsaved] = useState(false);
  useEffect(() => { const [v, saved] = storedView(); if (saved) setKept(writeView(v)); setLevelsTf(v.tf); setPicked(v.months); setOff(v.off); setBands(v.bands); setSingle(v.single); setFourth(v.fourth); setLog(v.log); setTall(v.tall); setLook(v.look); wanted.current = writeLook(v.look); const u = new URLSearchParams(location.search), s = u.get("s"); setTab(toTab(u.get("tab"))); if (s) { setSymbol(s); load(s); } }, [load]);
  useEffect(() => { if (!symbol) return; const t = setInterval(() => load(symbol, true), 15 * 60 * 1000); return () => clearInterval(t); }, [symbol, load]);

  // Keeps the address in step with the stock and tab. The first run is skipped, because the address has not been read yet.
  const started = useRef(false);
  useEffect(() => {
    if (!started.current) { started.current = true; return; }
    const u = new URLSearchParams(); if (symbol) u.set("s", symbol); if (tab !== "levels") u.set("tab", tab);
    history.replaceState(null, "", u.size ? `?${u}` : location.pathname);
  }, [symbol, tab]);

  const patterns = data?.views[tf].patterns ?? [], key = (p: { name: string; stage: string }) => `${p.name}|${p.stage}`;
  const pattern = patterns.find(p => key(p) === chosen) ?? patterns[0] ?? null;
  const zones = data?.views[tf].zones ?? null, shaded = useMemo(() => (view === "patterns" && bands && zones ? drawnZones(zones.list, fourth) : []), [view, bands, zones, fourth]);
  const study = data?.views[tf].rsi ?? null, divergence = study?.list.find(d => d.key === chosenRsi) ?? study?.list[0] ?? null;
  const count = data?.views[tf].waves[0] ?? null;
  const big = view === "waves" && degree === "big" ? data?.views[tf].big ?? null : null;
  const plan = data?.views[tf].plan ?? null;
  const levels = useMemo(() => !data ? [] : view === "demark" && plan ? [
    { price: plan.target, label: `${plan.side === "buy" ? "target" : "target (support)"} ${pct(plan.away.target)}`, color: "#2456c7" },
    { price: plan.trigger, label: plan.fired ? "trigger (passed)" : `trigger: close ${plan.side === "buy" ? "above" : "below"}`, color: plan.side === "buy" ? "#137a43" : "#b3261e" },
    { price: plan.stop, label: `${plan.side === "buy" ? "support" : "resistance"} ${pct(plan.away.stop)}`, color: plan.side === "buy" ? "#b3261e" : "#8a5a00" },
  ] : view === "patterns" && pattern ? [
    { price: pattern.level, label: pattern.side === "up" ? "breakout" : "breakdown", color: pattern.side === "up" ? "#137a43" : "#b3261e" }, { price: pattern.stop, label: "stop", color: "#8a5a00" },
    ...pattern.targets.map((t, k) => ({ price: t, label: `target ${k + 1} (${k === 0 && pattern.hit1 ? "reached" : pct(pattern.upside[k])})`, color: "#2456c7" })),
  ] : view === "patterns" ? [] : view === "rsi" && divergence ? !divergence.live ? [] : [
    { price: divergence.trigger, label: "RSI trigger", color: divergence.side === "up" ? "#137a43" : "#b3261e" }, { price: divergence.stop, label: "stop", color: "#8a5a00" },
    ...divergence.targets.map((t, k) => ({ price: t, label: `target ${k + 1} (${k === 0 && divergence.hit1 ? "reached" : pct(divergence.upside[k])})`, color: "#2456c7" })),
  ] : big ? [
    ...(big.levels.first != null ? [{ price: big.levels.first, label: "first confirmation", color: "#137a43" }] : []),
    ...(big.levels.confirm != null ? [{ price: big.levels.confirm, label: big.stage === "wave 4" || big.stage === "wave 5 possible" ? "wave (3) end" : "wave (1) end", color: "#2456c7" }] : []),
    ...(big.levels.hurdle != null ? [{ price: big.levels.hurdle, label: big.stage === "turning" ? "first sign of a turn" : "next hurdle", color: "#6b4fa0" }] : []),
    ...(big.levels.turn != null ? [{ price: big.levels.turn, label: "wave (3) may have ended", color: "#6b4fa0" }] : []),
    ...(big.levels.warning != null ? [{ price: big.levels.warning, label: "warning", color: "#d98200" }] : []),
    { price: big.levels.invalid, label: big.stage === "turning" ? `${big.dir === "up" ? "fall" : "rise"} continues` : big.levels.fromStart ? `count fails (here or ${big.dir === "up" ? "lower" : "higher"})` : "count fails", color: big.stage === "turning" ? "#2456c7" : "#b3261e" },
    ...big.levels.targets.slice(0, big.stage === "wave 3" ? 2 : 1).map((t, k) => ({ price: t, label: `${k ? "target 2" : "target"}${big.levels.approx ? " (approx.)" : ""}`, color: "#137a43" })),
    ...[...(big.correction?.levels ?? []), ...big.zone].map(l => ({ ...l, color: "#d98200" })),
  ] : view === "waves" && count ? [
    { price: count.trigger, label: "confirms", color: count.bias === "up" ? "#137a43" : "#b3261e" }, { price: count.invalidation, label: "cancels", color: "#8a5a00" },
    ...count.targets.map((t, k) => ({ price: t, label: `target ${k + 1}`, color: "#2456c7" })),
    ...count.zone.map(l => ({ ...l, color: "#d98200" })),
  ] : [
    { price: data.plans.daily.trigger, label: "trigger", color: "#137a43" }, { price: data.plans.daily.support, label: "support", color: "#b3261e" },
    { price: data.plans.daily.targets[0], label: "target 1", color: "#2456c7" },
  ], [data, view, plan, pattern, divergence, count, big]);
  // Both daily Elliott views can be scrolled back to the first price. The other views keep the last 750 days.
  const full = useMemo(() => (data && view === "waves" && tf === "daily" ? fullDaily(data) : null), [data, view, tf]);
  const x = data?.[tf];
  // The Levels chart keeps its own timeframe, because only it has a monthly one.
  const main = useMemo(() => (data && tab === "levels" ? levelsChart(data, levelsTf) : null), [data, tab, levelsTf]);
  const emas = useMemo(() => main?.averages.filter(a => !off.includes(String(a.days))) ?? [], [main, off]), lines = useMemo(() => (data ? planLines(data.plans, levelsTf, data.price, off, phone) : []), [data, levelsTf, off, phone]);
  const toggle = (id: string) => setOff(off.includes(id) ? off.filter(x => x !== id) : [...off, id]);
  /** The levels of the timeframe on the chart, which the notes describe. */
  const own = data?.plans[levelsTf] ?? null;
  const allZones = !data ? [] : tab !== "levels" ? zones?.list ?? [] : levelsTf === "monthly" ? data.monthlyZones : data.views[levelsTf].zones.list, more = allZones.length > drawnZones(allZones, false).length;
  const fourthBox = <><h3>Support and resistance</h3><label title={more ? "Shows the furthest support and resistance as well" : "This chart has no more than three supports and three resistances"}><input type="checkbox" checked={fourth && more} disabled={!bands || !more} onChange={e => setFourth(e.target.checked)} />4th lines</label></>;
  const linesMenu = data && <Menu title="Lines" label="Lines on the chart">
    {fourthBox}
    {data.plans[levelsTf] && <><h3>Support and confirmation from</h3>{([["daily", "Daily levels"], ["weekly", "Weekly levels"], ["monthly", "Monthly levels"]] as const).filter(([id]) => data.plans[id] && (id === levelsTf || levelsTf === "daily")).map(([id, name]) => { const line = id === levelsTf ? "own" : id; return <label key={id}><input type="checkbox" checked={!off.includes(line)} onChange={() => toggle(line)} />{id === levelsTf ? <i style={{ background: "#b3261e" }} /> : <i className="dashed" />}{name}</label>; })}</>}
    <h3>EMA of daily closes</h3>
    {EMAS.map(([days, color]) => { const has = main?.averages.some(a => a.days === days) ?? false; return <label key={days} title={has ? undefined : "Too little price history"}><input type="checkbox" checked={has && !off.includes(String(days))} disabled={!has} onChange={() => toggle(String(days))} /><i style={{ background: color }} />{days} days</label>; })}
  </Menu>;
  const mainZones = useMemo(() => (!data || !bands ? [] : drawnZones(levelsTf === "monthly" ? data.monthlyZones : data.views[levelsTf].zones.list, fourth)), [data, bands, levelsTf, fourth]);
  useEffect(() => { const m = matchMedia("(max-width:640px)"), set = () => setPhone(m.matches); set(); m.addEventListener("change", set); return () => m.removeEventListener("change", set); }, []);
  const ranges = data ? offered((data.older.prices[0] ?? data.prices[0])[0], data.lastBar) : [], months = Math.min(picked[levelsTf] ?? startRange(levelsTf, phone), ranges.at(-1) ?? 120);
  // Measured again when something above the chart can have moved it.
  const frame = useRef<HTMLDivElement>(null), [fill, setFill] = useState(HEIGHT);
  useLayoutEffect(() => {
    const fit = () => { if (frame.current) setFill(fillHeight(innerHeight, frame.current.getBoundingClientRect().top + scrollY)); };
    fit(); addEventListener("resize", fit); return () => removeEventListener("resize", fit);
  }, [main, rail, unsaved, seen.length]);
  // Shared by the Levels chart and the Patterns section.
  const now = writeView({ tf: levelsTf, months: picked, look, off, bands, single, fourth, log, tall });
  const saveView = () => { try { localStorage.setItem(VIEW, now); setKept(now); setUnsaved(false); } catch { setUnsaved(true); } };
  const keep = <button type="button" className="control save" disabled={now === kept} title="Opens the charts this way next time, in this browser." onClick={saveView}>{now === kept ? "View saved" : "Save view"}</button>;
  const unsavedNote = unsaved && <p className="warn">This browser does not allow the page to save the view.</p>;
  const shade = <><label className="control end"><input type="checkbox" checked={bands} onChange={e => setBands(e.target.checked)} />Support and resistance</label><span className="ranges" role="group" aria-label="Show each level as">{([[false, "Bands"], [true, "Average"]] as const).map(([v, label]) => <button key={label} aria-pressed={single === v} disabled={!bands} title={v ? "One line at the average price of the turns" : "From the lowest to the highest turn"} onClick={() => setSingle(v)}>{label}</button>)}</span></>;
  // On at first, by the owner's choice. Only a saved view can open the charts with it off.
  const scale = <label className="control log" title="Equal percentage moves are drawn at equal height"><input type="checkbox" checked={log} onChange={e => setLog(e.target.checked)} />Log</label>;
  const turnsFailed = data?.turns.failed && <p className="warn">The saved turn sizes could not be read, so the standard {percent(FIXED.daily)}%, {percent(FIXED.weekly)}% and {percent(FIXED.monthly)}% are used.</p>;
  const action = zones && <section className="card">
            <h2>Price action ({tf})</h2>
            <Sections items={zones.action} />
            <h3>At the zones, last 20 {tf === "daily" ? "trading days" : "weeks"}</h3>
            {zones.events.length === 0 ? <p>Price has not tested or broken a zone.</p> :
              <table><thead><tr><th>What happened</th><th>{tf === "daily" ? "Date" : "Week of"}</th><th>Followed through</th></tr></thead><tbody>
                {zones.events.map(e => <tr key={e.name + e.date + e.text}><td><b className={e.side === "up" ? "up" : "dn"}>{e.name}</b><div>{e.text}</div></td><td style={{ whiteSpace: "nowrap" }}>{day(e.date)}</td><td>{e.record}</td></tr>)}
              </tbody></table>}
            <div className="mute">&ldquo;Followed through&rdquo; is how often price then went two normal {tf === "daily" ? "days'" : "weeks'"} ranges the expected way before going that far the other way. Zones are worked out afresh each {tf === "daily" ? "day" : "week"}, so an event can name slightly different prices from the zones listed now.{zones.untested}</div>
  </section>;
  // The eight stocks opened last, as tabs. Each keeps the price from when it was opened, so an older one shows its date in place of the change.
  useEffect(() => { try { const x = JSON.parse(localStorage.getItem(RECENT) ?? "[]"); if (Array.isArray(x)) setSeen(x.filter(s => typeof s?.symbol === "string" && Number.isFinite(s.price) && Number.isFinite(s.change) && typeof s.day === "string").slice(0, 8)); setRail(localStorage.getItem(RAIL) === "1"); } catch { /* storage can be blocked */ } }, []);
  useEffect(() => {
    if (!data) return; const now = { symbol: data.symbol, price: data.price, change: data.change, day: data.lastBar };
    setSeen(old => { const next = old.some(x => x.symbol === now.symbol) ? old.map(x => (x.symbol === now.symbol ? now : x)) : [now, ...old].slice(0, 8); try { localStorage.setItem(RECENT, JSON.stringify(next)); } catch { /* the tabs still work for this visit */ } return next; });
  }, [data]);
  const time = data && new Date(data.asOf).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }), title = TABS.find(([id]) => id === tab)![1], stock = tab !== "wave3" && tab !== "score", today = seen.reduce((a, x) => (x.day > a ? x.day : a), "");

  return (
    <main className={`aa${rail ? " is-nav-rail" : ""}`}>
      <aside className="aa-side">
        <div className="aa-brand"><span className="aa-brand-mark">TA</span><span className="aa-brand-text"><b className="aa-brand-title">TECHNICAL ANALYSIS</b><span className="aa-brand-sub">NSE AND BSE</span></span>
          <button type="button" className="aa-collapse" aria-label={rail ? "Show the menu" : "Hide the menu"} onClick={() => { setRail(!rail); try { localStorage.setItem(RAIL, rail ? "0" : "1"); } catch { /* the menu still changes for this visit */ } }}><svg viewBox="0 0 24 24"><path d={rail ? "M9 6l6 6-6 6" : "M15 6l-6 6 6 6"} /></svg></button></div>
        <ul className="aa-nav" aria-label="Sections">
          {TABS.map(([id, label]) => <li key={id}><button type="button" className="aa-nav-btn" title={label} aria-current={tab === id ? "page" : undefined} onClick={() => open(id)}><svg viewBox="0 0 24 24"><path d={ICONS[id]} /></svg><span className="aa-nav-label">{label}</span></button></li>)}
        </ul>
      </aside>
      <div className="aa-main">
        <div className="aa-strip">
          <form className="search" onSubmit={e => { e.preventDefault(); if (hits[0]) pick(hits[0].symbol); }}>
            <input aria-label="Search stock, ETF or index" placeholder="Search a stock, ETF or index" value={q} onChange={e => setQ(e.target.value)} />
            {hits.length > 0 && <ul>{hits.map(h => <li key={h.symbol}><button type="button" onClick={() => pick(h.symbol)}><span>{h.name}</span><span className="mute">{h.symbol}</span></button></li>)}</ul>}
            {note && <div className="mute small" role="status">{note}</div>}
          </form>
          {data && stock && <>
            <span className="aa-chip"><span className="aa-chip-key">{short(data.symbol)}</span><span className="aa-chip-val">₹{data.price.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span><span className={data.change >= 0 ? "up" : "dn"}>{pct(data.change)}</span></span>
            <span className="aa-chip"><span className="aa-chip-key">TREND</span><span className="aa-chip-val">{data.state}</span></span>
            <span className="aa-chip-note">{day(data.lastBar)}, {time} IST</span>
          </>}
        </div>
        <h1 className="aa-title">{title}{data && stock && <span className="mute"> · {data.name}</span>}</h1>
        <div className="aa-body">
          {stock && seen.length > 0 && <div className="pl-tabs" role="group" aria-label="Recent stocks">{seen.map(x => <button key={x.symbol} type="button" className={`pl-tab${x.symbol === (data?.symbol ?? symbol) ? " is-active" : ""}`} onClick={() => pick(x.symbol)}>{short(x.symbol)}<span className="pl-tab-px">{f(x.price)}{x.day < today ? <span className="pl-tab-chg pl-tab-chg--neu">{day(x.day)}</span> : <span className={`pl-tab-chg pl-tab-chg--${x.change >= 0 ? "pos" : "neg"}`}>{pct(x.change)}</span>}</span></button>)}</div>}
          {tab === "wave3" && <Wave3 />}
          {tab === "score" && <Score />}
          {stock && !symbol && <div className="card">Search for a stock above.</div>}
          {stock && busy && <div className="card">Loading {symbol}…</div>}
          {stock && err && <div className="card dn">{err}</div>}
          {stock && data && x && <>
            {tab === "levels" && <>
        <section className="card">
          <div className="tabs">{([["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"]] as const).map(([v, label]) => <button key={v} aria-pressed={levelsTf === v} onClick={() => setLevelsTf(v)}>{label}</button>)}<span className="ranges" role="group" aria-label="Period">{RANGES.map(([label, n]) => <button key={n} aria-pressed={months === n} disabled={!ranges.includes(n)} title={ranges.includes(n) ? undefined : "Too little price history"} onClick={() => setPicked({ ...picked, [levelsTf]: n })}>{label}</button>)}</span>{shade}{scale}<Height tall={tall[levelsTf]} tf={levelsTf} set={v => setTall(t => ({ ...t, [levelsTf]: v }))} /><TurnSizes turns={data.turns} tf={levelsTf} saved={() => load(symbol, true)} /><LookBackMenu look={look} tf={levelsTf} pick={pickLook} />{linesMenu}{keep}</div>
          {turnsFailed}{unsavedNote}
          {main && <div ref={frame}><Chart data={main} averages={emas} view="patterns" tf={levelsTf} plan={null} pattern={null} zones={mainZones} divergence={null} trendline={NO_LINE} waveBars={0} big={null} levels={lines} log={log} single={single} open={barsIn(main.bars, data.lastBar, months)} tall={tallPixels(tall[levelsTf], fill)} below={Math.round(BELOW * tallPixels(tall[levelsTf], fill))} priceBox={levelsTf} /></div>}
          <div className="key">{emas.map(a => <span key={a.days}><i style={{ background: a.color }} />EMA {a.days}</span>)}</div>
          <details className="more slim"><summary>{own ? [...own.notes.slice(1).map(n => n.title), `Reward to risk ${own.rr.toFixed(1)} / ${own.rr2.toFixed(1)}`].join(" · ") : "How to read this chart"}</summary>
          {own && <div className="facts">{own.notes.map(n => <div key={n.title}><h2>{n.title}</h2><p>{n.text}</p></div>)}<div title="Entry at the confirmation level, stop just under support, or one normal movement under confirmation (half on monthly) if support is closer than that"><h2>Reward to risk, target 1 / 2</h2><p><b>{own.rr.toFixed(1)} / {own.rr2.toFixed(1)}</b></p></div></div>}
          <div className="mute">Drag the chart for earlier prices. Averages are of daily closes. Lower panel: RSI (14).{mainZones.length ? `${single ? SINGLES : BANDS} They come from turns ${lookText(data.look[levelsTf])}.` : ""}{data.older.adjusted && mainZones.some(z => z.touches[0].time < data.prices[0][0]) ? " Some turns are over ten years old, and those prices were adjusted for splits or demergers." : ""}{lines.length ? " Solid green and red lines are this chart's confirmation and primary support, which follow stricter rules than the bands, so their prices can differ. Dashed ones come from the weekly and monthly charts." : ""}</div>
          </details>
          {data.warnings.map(t => <p key={t} className="warn">{t}</p>)}
          <details className="more"><summary>Daily Elliott reading</summary>{data.elliott.map(t => <p key={t}>{t}</p>)}</details>
        </section>
        <LevelsLedger data={data} /></>}
            {tab === "indicators" && <Indicators panel={data.panel} />}
            {(tab === "waves" || tab === "demark" || tab === "patterns" || tab === "rsi") && <>
        <section className="card">
          <div className="tabs">
            {(["daily", "weekly"] as const).map(v => <button key={v} aria-pressed={tf === v} onClick={() => setTf(v)}>{v === "daily" ? "Daily" : "Weekly"}</button>)}
            {view === "patterns" && <TurnSizes turns={data.turns} tf={tf} saved={() => load(symbol, true)} />}
            {view === "patterns" && <LookBackMenu look={look} tf={tf} pick={pickLook} />}
            {view === "patterns" && <Menu title="Lines" label="Lines on the chart">{fourthBox}</Menu>}
            {view === "patterns" && shade}
            {scale}
            {view === "patterns" && keep}
          </div>
          {view === "patterns" && turnsFailed}{view === "patterns" && unsavedNote}
          {view === "demark" && <div className="plan">
            <div><b>{plan ? plan.heading : `No ${tf} 9 or 13 is in play`}</b> <span className="mute">{plan ? plan.status : `${data.views[tf].noPlan} The general levels from the daily chart are drawn instead.`}</span></div>
            <div className="levels">{[...levels].sort((a, b) => b.price - a.price).map(l => <div key={l.label} style={{ borderLeft: `3px solid ${l.color}`, paddingLeft: 10 }}>{l.label[0].toUpperCase() + l.label.slice(1)}<b style={{ color: l.color }}>₹{f(l.price)}</b></div>)}</div>
          </div>}
          <Chart data={full ?? (big && tf === "weekly" && data.charts.long || data.charts[tf])} view={view} tf={tf} plan={plan} pattern={pattern} zones={shaded} divergence={divergence} trendline={data.views[tf].rsi.trendline} waveBars={big ? big.bars : count?.bars ?? 0} big={big} levels={levels} log={log} single={single} />
          <div className="mute">Grey 20, blue 50, purple 200 period average. Lower panel: RSI (14). {view === "demark" ? `Green under the bars: buy count, 1 to 9. Red above the bars: sell count. A filled circle is a completed 9. Blue: the countdown, 1 to 13, with the 13 in a circle and + where a 13 was put off. A run that breaks before 9 is not drawn. Drag the chart to see older counts, and drag the date axis to zoom.${plan ? " Levels belong to the signal named above the chart." : ""}` : view === "patterns" ? `${pattern ? "Dashed levels belong to the pattern drawn." : ""}${shaded.length ? (single ? SINGLES : BANDS) : ""}` : view === "rsi" && divergence ? `${divergence.live ? "Levels belong to the divergence drawn." : "This divergence has ended, so its levels are not drawn."}${study?.trendline.length ? " Dashed blue line: RSI trendline." : ""}` : big ? `${log ? "Log price scale. " : ""}Red: the move before. Blue: the main count. Dotted and dashed: smaller waves inside it.${big.correction ? " Orange: the A-B-C correction and its usual levels." : ""}${big.zone.length ? ` Orange levels: where ${big.zone[0].label.split(":")[0]} usually ends.` : ""}` : view === "waves" && count ? `Levels belong to the ${data.views[tf].waves.length > 1 ? "preferred " : ""}count drawn.` : "Levels are from the daily chart."}{full ? ` Drag the chart to see older prices, back to ${day(full.bars[0].time)}.${data.older.adjusted ? " Some of the oldest prices were adjusted for splits or demergers." : ""}` : ""}</div>
        </section>
        <div className="two">
          <div><section className="card">
            {view === "waves" && <>
              <h2>Elliott wave ({tf})</h2>
              <div className="tabs">{([["big", "Bigger picture"], ["recent", "Latest swings"]] as const).map(([v, label]) => <button key={v} aria-pressed={degree === v} onClick={() => setDegree(v)}>{label}</button>)}</div>
              {degree === "big" && (big ? <><h3>{big.heading}</h3><Sections items={big.sections} /></> : <p>There is too little price history for a bigger count.</p>)}
              {degree === "recent" && <>
              {data.views[tf].waves.length === 0 && <p>No clear count right now. The recent swings do not pass the wave rules, so none is drawn.</p>}
              {data.views[tf].waves.map(c => <div key={c.heading}><h3>{c.heading}</h3><Sections items={c.sections} /></div>)}
              {data.waveConflict && <p className="warn">{data.waveConflict}</p>}
              </>}
              <div className="mute">{degree === "big" ? "The bigger picture starts from the highest and lowest price on the chart. Smaller waves are called five only when they pass the published rules. " : ""}A wave is called done only after price has turned by the swing size from its end. Every count passes the published wave rules, but more than one count can do so, and analysts often disagree. Meeting more guidelines did not make counts more reliable in tests.</div>
            </>}
            {view === "demark" && <><h2>DeMark ({tf})</h2><Sections items={data.views[tf].demark} /></>}
            {view === "patterns" && <>
              <h2>Chart patterns ({tf})</h2>
              {!pattern && <p>No pattern is forming, and no breakout from the last 60 {tf === "daily" ? "trading days" : "weeks"} is still open.</p>}
              {patterns.length > 1 && <div className="tabs">{patterns.map(p => <button key={key(p)} aria-pressed={p === pattern} onClick={() => setChosen(key(p))}>{p.name} <span className={p.back ? "mute" : p.side === "up" ? "up" : "dn"}>{p.back ? "slipped back" : p.stage}</span></button>)}</div>}
              {pattern && <><h3>{pattern.name}, {pattern.side === "up" ? "bullish" : "bearish"} ({pattern.stage}{pattern.back ? ", but price has slipped back" : ""}{pattern.light ? " on light volume" : ""})</h3><Sections items={pattern.explain} /></>}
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
                  {study.events.map(e => <tr key={e.name + e.date}><td className={e.side === "up" ? "up" : e.side === "down" ? "dn" : ""}>{e.name}{e.provisional && <span className="mute"> (not final until the close)</span>}</td><td style={{ whiteSpace: "nowrap" }}>{day(e.date)}</td><td>{e.record}</td></tr>)}
                </tbody></table>}
              <div className="mute">RSI uses 14 periods and closing prices. A divergence compares two swings, each standing out from 5 bars on both sides, with RSI at least 3 points apart. The latest bar can change until the market closes.</div>
            </>}
          </section>{view === "patterns" && !pattern && action}</div>
          {view === "patterns" && zones && <div>
            <section className="card">
            <h2>Support and resistance ({tf})</h2>
            <table className="zones"><thead><tr><th>Zone</th><th>From price</th><th>Why it counts</th></tr></thead><tbody>
              {zones.list.map(z => <tr key={z.lo}><td><b>{single ? `₹${f(z.average)}` : f(z.lo) === f(z.hi) ? `₹${f(z.lo)}` : `₹${f(z.lo)} to ${f(z.hi)}`}</b><div className={z.role === "support" ? "sup" : z.role === "resistance" ? "res" : "mute"}>{z.role === "at price" ? "price is here" : z.role}</div>{single && f(z.lo) !== f(z.hi) && <div className="mute small">₹{f(z.lo)} to {f(z.hi)}</div>}</td><td>{z.role === "at price" ? "–" : pct(single ? (z.average / data.price - 1) * 100 : z.away)}</td><td>{z.text[0].toUpperCase() + z.text.slice(1)}.</td></tr>)}
            </tbody></table>
            {zones.list.length === 0 && <p>No turning points were found in this price history.</p>}
            <Sections items={zones.sections.slice(0, 1)} />
            <Sections items={zones.sections.slice(1)} />
              <div className="mute">A zone is a price band where swings of at least {percent(data.turns[tf])}% turned two or more times {lookText(data.look[tf])}. Only finished {tf === "daily" ? "days" : "weeks"} count.</div>
            </section>
            {pattern && action}
          </div>}
        </div>
            </>}
            {tab === "signals" && <>
        <section className="card">
          <h2>Patterns and signals, last 15 trading days</h2>
          {data.forming.map(p => <p key={p.name}><b>{p.name} forming</b> at ₹{f(p.level)}. <span className="mute">{p.note}</span></p>)}
          {data.recent.length === 0 ? <p>No signal has triggered.</p> :
            <table><thead><tr><th>Signal</th><th>Date</th><th>Record across the test universe</th></tr></thead><tbody>
              {data.recent.map((s: any) => <tr key={s.name + s.date}><td className={s.bearish ? "dn" : "up"}>{s.name}{s.provisional && <span className="mute"> (not final until the close)</span>}</td><td>{s.date}</td><td>
                {!s.record ? "Not tested" : s.bearish ? `${s.record.n} cases; next 60 days ${pct(s.record.excess60)} vs average stock` : `${s.record.n} cases; ${s.record.win}% winners; average ${pct(s.record.avg)} per trade`}
              </td></tr>)}
            </tbody></table>}
        </section>
        <details className="card fold">
          <summary><h2>How buy signals did on this stock (up to 10 years)</h2></summary>
          {data.history.length === 0 ? <p>Not enough history.</p> :
            <table><thead><tr><th>Signal</th><th>Cases</th><th>Winners</th><th>Average per trade</th><th>All stocks: average</th></tr></thead><tbody>
              {data.history.map(h => <tr key={h.name}><td>{h.name}</td><td>{h.n}{h.n < 10 && <span className="mute"> (too few)</span>}</td><td>{h.win.toFixed(0)}%</td><td className={h.avg >= 0 ? "up" : "dn"}>{pct(h.avg)}</td><td>{pct((record.buy as any)[h.name]?.avg ?? 0)}</td></tr>)}
            </tbody></table>}
          <div className="mute">Buy at next open, stop at the signal low, target twice the risk, exit after 60 days, 0.3% cost. A random entry across all stocks averaged {pct(record.buy["Random day (benchmark)"].avg)}. Past results do not predict future ones.</div>
        </details>
            </>}
          </>}
          <p className="aa-note">Rule-based readings from delayed data. Not investment advice.</p>
        </div>
      </div>
    </main>
  );
}
