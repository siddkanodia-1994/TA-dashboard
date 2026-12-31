"use client";
import { type FormEvent, useEffect, useState } from "react";
import type { Analysis } from "@/lib/analyze";
import { FIXED, LIMITS, percent } from "@/lib/turn-sizes";
import type { LevelsFrame } from "@/lib/levels-chart";
import Menu from "./Menu";

const KEY = "owner-key";
/** Shows the reversal that counts as a turn. The owner can save other numbers for everyone, and the server checks the key. */
export default function TurnSizes({ turns, tf, saved }: { turns: Analysis["turns"]; tf: LevelsFrame; saved: () => void }) {
  const [daily, setDaily] = useState(percent(turns.daily)), [weekly, setWeekly] = useState(percent(turns.weekly)), [monthly, setMonthly] = useState(percent(turns.monthly));
  const [key, setKey] = useState(""), [kept, setKept] = useState(false), [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { try { const k = localStorage.getItem(KEY); if (k) { setKey(k); setKept(true); } } catch { /* storage can be blocked */ } }, []);
  useEffect(() => { setDaily(percent(turns.daily)); setWeekly(percent(turns.weekly)); setMonthly(percent(turns.monthly)); }, [turns.daily, turns.weekly, turns.monthly]);
  const forget = () => { try { localStorage.removeItem(KEY); } catch { /* storage can be blocked */ } setKey(""); setKept(false); };
  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setNote("");
    const send = (x: string) => (x.trim() ? Number(x) : null);
    const r = await fetch("/api/turns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ daily: send(daily), weekly: send(weekly), monthly: send(monthly), key }) }).catch(() => null), j = await r?.json().catch(() => null);
    setBusy(false);
    if (!r?.ok) { if (r?.status === 403) forget(); setNote(j?.error ?? "The dashboard could not be reached. Please try again."); return; }
    try { localStorage.setItem(KEY, key); setKept(true); } catch { /* storage can be blocked */ }
    setNote("Saved for all stocks."); saved();
  };
  const box = (name: string, id: LevelsFrame, v: string, set: (s: string) => void) => <label>{name}<span><input type="number" inputMode="decimal" step="0.1" min={LIMITS[id][0]} max={LIMITS[id][1]} required value={v} onChange={e => set(e.target.value)} />%</span></label>;
  return <Menu title={`Turn size: ${percent(turns[tf])}%`} label="Reversal that counts as a turn">
    <form className="turns" onSubmit={save}>
      <p>A high or low counts as a turn after price reverses by this much. It applies to all stocks. The confirmation and primary support lines keep their own sizes.</p>
      {box("Daily", "daily", daily, setDaily)}{box("Weekly", "weekly", weekly, setWeekly)}{box("Monthly", "monthly", monthly, setMonthly)}
      {kept ? <p>This browser remembers your owner key. <button type="button" className="link" onClick={forget}>Forget it</button></p>
        : <label>Owner key<input type="password" autoComplete="off" required value={key} onChange={e => setKey(e.target.value)} /></label>}
      <div><button className="control" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" className="link" onClick={() => { setDaily(percent(FIXED.daily)); setWeekly(percent(FIXED.weekly)); setMonthly(percent(FIXED.monthly)); }}>Fill in {percent(FIXED.daily)}%, {percent(FIXED.weekly)}% and {percent(FIXED.monthly)}%</button></div>
      <p role="status">{note || "Only the owner can save."}</p>
    </form>
  </Menu>;
}
