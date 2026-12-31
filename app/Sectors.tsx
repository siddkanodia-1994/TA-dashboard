"use client";
import { type FormEvent, useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { Quote } from "@/lib/data";
import { day } from "@/lib/explain";
import { applyEdit, MOST, readList, type Edit, type Sector } from "@/lib/sector-list";
import useSearch from "./useSearch";

export const short = (s: string) => s.replace(/\.(NS|BO)$/, "").replace(/^\^/, "");
const OPEN = "sector-open", TRIAL = "sectors-trial", KEY = "owner-key";
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; /* storage can be blocked */ } };
const put = (k: string, v: string | null) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* it still works for this visit */ } };
const f = (x: number) => x.toLocaleString("en-IN", { maximumFractionDigits: x < 100 ? 2 : 0 }), pct = (x: number) => `${x > 0 ? "+" : ""}${x.toFixed(1)}%`;

/** A row of sectors with the stocks of the open one below it. The owner adds and removes both; on a preview the browser keeps a trial copy. */
export default function Sectors({ symbol, now, pick, moved }: { symbol: string; now: Quote | null; pick: (s: string) => void; /** Called when the chart below may have moved. */ moved: () => void }) {
  const [list, setList] = useState<Sector[] | null>(null), [trial, setTrial] = useState(false), [failed, setFailed] = useState(""), [chosen, setChosen] = useState("");
  const [editing, setEditing] = useState(false), [adding, setAdding] = useState(false), [name, setName] = useState(""), [title, setTitle] = useState(""), [sure, setSure] = useState(false);
  const [key, setKey] = useState(""), [note, setNote] = useState(""), [busy, setBusy] = useState(false), [quotes, setQuotes] = useState<Record<string, Quote>>({}), [asked, setAsked] = useState("");
  const [q, setQ] = useState(""), { hits, note: searchNote } = useSearch(q);
  useEffect(() => {
    setChosen(get(OPEN) ?? ""); setKey(get(KEY) ?? "");
    fetch("/api/sectors", { cache: "no-store" }).then(r => r.json()).then(j => {
      if (!Array.isArray(j.sectors)) throw new Error();
      setTrial(j.trial); setList((j.trial && readList(get(TRIAL))) || j.sectors);
    }).catch(() => setFailed("The sectors could not be read. Refresh the page to try again."));
  }, []);
  const sector = list?.find(s => s.name === chosen) ?? list?.[0] ?? null, stocks = sector?.stocks.join(",") ?? "";
  useLayoutEffect(() => { if (!editing && !adding) moved(); }, [editing, adding, list, chosen, failed, moved]);
  useEffect(() => {
    if (!stocks) return; let gone = false;
    const load = () => fetch(`/api/quotes?symbols=${encodeURIComponent(stocks)}`, { cache: "no-store" }).then(r => r.json()).then(j => { if (!gone && Array.isArray(j)) setQuotes(old => ({ ...old, ...Object.fromEntries(j.map((x: Quote) => [x.symbol, x])) })); }).catch(() => { /* tabs without a price say so */ }).finally(() => { if (!gone) setAsked(stocks); });
    load(); const t = setInterval(load, 15 * 60 * 1000); return () => { gone = true; clearInterval(t); };
  }, [stocks]);
  // The open stock was read last, so its own price wins.
  const shown = useMemo<{ symbol: string; quote?: Quote }[]>(() => (sector?.stocks.map(s => ({ symbol: s, quote: now?.symbol === s ? now : quotes[s] })) ?? []), [sector, now, quotes]);
  const today = shown.reduce((a, x) => (x.quote && x.quote.day > a ? x.quote.day : a), "");

  const show = (n: string) => { setChosen(n); put(OPEN, n); setSure(false); setNote(""); setQ(""); setTitle(n); };
  const send = async (e: Edit): Promise<boolean> => {
    if (busy || !list) return false; setNote(""); setSure(false);
    if (trial) { const next = applyEdit(list, e); if (typeof next === "string") { setNote(next); return false; } setList(next); put(TRIAL, JSON.stringify(next)); return true; }
    if (!key) { setNote("Enter your owner key first."); return false; }
    setBusy(true);
    const r = await fetch("/api/sectors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ edit: e, key }) }).catch(() => null), j = await r?.json().catch(() => null);
    setBusy(false);
    if (!r?.ok || !Array.isArray(j?.sectors)) { if (r?.status === 403) { setKey(""); put(KEY, null); setKept(false); } setNote(j?.error ?? "The dashboard could not be reached. Please try again."); return false; }
    setList(j.sectors); put(KEY, key); setKept(true); return true;
  };
  const [kept, setKept] = useState(false); useEffect(() => setKept(!!get(KEY)), []);
  const clean = (s: string) => s.trim().replace(/\s+/g, " ");
  const create = async (e: FormEvent) => { e.preventDefault(); if (await send({ op: "create", name })) { show(clean(name)); setName(""); setAdding(false); setEditing(true); } };
  const rename = async (e: FormEvent) => { e.preventDefault(); if (sector && await send({ op: "rename", name: sector.name, to: title })) { show(clean(title)); setNote("Renamed."); } };
  const remove = async () => { if (!sector) return; if (!sure) { setSure(true); return; } if (await send({ op: "delete", name: sector.name })) { setEditing(false); setChosen(""); put(OPEN, null); } };
  const add = async (s: string) => { if (sector && await send({ op: "add", name: sector.name, symbol: s })) { setQ(""); setNote(`${short(s)} added.`); } };
  const keyBox = !trial && !kept && <label>Owner key<input type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} /></label>;
  const active = (s: string) => s === symbol || s === now?.symbol;

  return <div className="sectors">
    <div className="tabs" role="group" aria-label="Sectors">
      {list?.map(({ name: n }) => <button key={n} type="button" aria-pressed={n === sector?.name} onClick={() => show(n)}>{n}</button>)}
      {list && <button type="button" className="plus" aria-expanded={adding} onClick={() => { setAdding(!adding); setEditing(false); setNote(""); }}>+ Add sector</button>}
    </div>
    {adding && <form className="sector-edit" onSubmit={create}>
      <label>New sector<input autoFocus maxLength={MOST.name} placeholder="For example, Banks" value={name} onChange={e => setName(e.target.value)} /></label>{keyBox}
      <button className="control" disabled={busy}>{busy ? "Saving…" : "Create"}</button><button type="button" className="control" onClick={() => { setAdding(false); setNote(""); }}>Cancel</button>
      {note && <span role="status">{note}</span>}
    </form>}
    {failed && <p className="warn">{failed}</p>}
    {sector && <div className="pl-tabs" role="group" aria-label={`Stocks in ${sector.name}`}>
      {shown.map(({ symbol: s, quote: x }) => <span key={s} className={`stock${active(s) ? " is-active" : ""}`}>
        <button type="button" className={`pl-tab${active(s) ? " is-active" : ""}`} onClick={() => pick(s)}>{short(s)}<span className="pl-tab-px">{!x ? (asked === stocks ? "No price" : "…") : <>{f(x.price)}{x.day < today ? <span className="pl-tab-chg pl-tab-chg--neu">{day(x.day)}</span> : <span className={`pl-tab-chg pl-tab-chg--${x.change >= 0 ? "pos" : "neg"}`}>{pct(x.change)}</span>}</>}</span></button>
        {editing && <button type="button" className="cut" disabled={busy} aria-label={`Remove ${short(s)} from ${sector.name}`} title={`Remove from ${sector.name}`} onClick={async () => { if (await send({ op: "remove", name: sector.name, symbol: s })) setNote(`${short(s)} removed.`); }}>×</button>}
      </span>)}
      <button type="button" className="pl-tab edit" aria-expanded={editing} onClick={() => { setEditing(!editing); setAdding(false); setTitle(sector.name); setNote(""); setSure(false); setQ(""); }}>{editing ? "Done" : sector.stocks.length ? "+ Add / remove" : "+ Add stocks"}</button>
    </div>}
    {editing && sector && <div className="sector-edit">
      {keyBox}
      <form className="search" onSubmit={e => { e.preventDefault(); if (hits[0]) add(hits[0].symbol); }}>
        <input autoFocus aria-label={`Add a stock to ${sector.name}`} placeholder={`Add a stock to ${sector.name}`} value={q} onChange={e => setQ(e.target.value)} />
        {hits.length > 0 && <ul>{hits.map(h => <li key={h.symbol}><button type="button" disabled={busy} onClick={() => add(h.symbol)}><span>{h.name}</span><span className="mute">{h.symbol}</span></button></li>)}</ul>}
      </form>
      {now && !sector.stocks.includes(now.symbol) && <button type="button" className="control" disabled={busy} onClick={() => add(now.symbol)}>+ {short(now.symbol)}</button>}
      <form className="rename" onSubmit={rename}><input aria-label="Sector name" maxLength={MOST.name} value={title} onChange={e => setTitle(e.target.value)} /><button className="control" disabled={busy || clean(title) === sector.name}>Rename</button></form>
      <button type="button" className="control danger" disabled={busy} onClick={remove}>{sure ? `Yes, delete ${sector.name}` : "Delete sector"}</button>
      <span role="status">{note || searchNote || (trial ? "Preview: changes stay in this browser." : "")}</span>
    </div>}
  </div>;
}
