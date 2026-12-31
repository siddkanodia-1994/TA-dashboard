import { useEffect, useState } from "react";
export type Hit = { symbol: string; name: string; exchange: string };
/** Looks up stocks a moment after the last key press. Used by the search at the top and by the sectors. */
export default function useSearch(q: string): { hits: Hit[]; note: string } {
  const [hits, setHits] = useState<Hit[]>([]), [note, setNote] = useState("");
  useEffect(() => {
    setNote(""); if (q.trim().length < 2) { setHits([]); return; }
    const c = new AbortController(), failed = "Search is not working right now. Please try again.";
    const t = setTimeout(() => fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: c.signal }).then(r => r.json()).then(j => { const found = Array.isArray(j) ? j : []; setHits(found); setNote(found.length ? "" : j.error ? failed : "No NSE or BSE match."); }).catch(() => { if (!c.signal.aborted) setNote(failed); }), 250);
    return () => { clearTimeout(t); c.abort(); };
  }, [q]);
  return { hits, note };
}
