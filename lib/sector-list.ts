// The sectors above the chart and the rules for changing them. Used by the server, and by the browser on a preview, which has no database.
export type Sector = { name: string; stocks: string[] };
export type Edit = { op: "create" | "delete"; name: string } | { op: "rename"; name: string; to: string } | { op: "add" | "remove"; name: string; symbol: string };
export const MOST = { sectors: 40, stocks: 50, name: 40 };
export const isSymbol = (x: unknown): x is string => typeof x === "string" && /^([A-Z0-9&\-_]{1,25}\.(NS|BO)|\^[A-Z0-9.]{2,20})$/.test(x);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** The list after one edit, or a sentence that says why it was refused. A stock may be in several sectors. */
export function applyEdit(list: Sector[], e: Edit): Sector[] | string {
  if (typeof (e as any)?.name !== "string") return "That change was not understood.";
  const free = (raw: unknown, except?: string): { name: string } | string => {
    const name = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
    if (!name) return "Give the sector a name.";
    if (name.length > MOST.name) return `Use at most ${MOST.name} characters for the name.`;
    if (list.some(s => s.name !== except && same(s.name, name))) return `There is already a sector called ${name}.`;
    return { name };
  };
  if (e.op === "create") {
    if (list.length >= MOST.sectors) return `There is room for ${MOST.sectors} sectors.`;
    const n = free(e.name); return typeof n === "string" ? n : [...list, { name: n.name, stocks: [] }];
  }
  const s = list.find(x => x.name === e.name); if (!s) return "That sector is no longer there. Refresh the page to see the current list.";
  const swap = (next: Sector) => list.map(x => (x === s ? next : x));
  if (e.op === "delete") return list.filter(x => x !== s);
  if (e.op === "rename") { const n = free(e.to, s.name); return typeof n === "string" ? n : swap({ ...s, name: n.name }); }
  if (e.op === "remove") return swap({ ...s, stocks: s.stocks.filter(x => x !== e.symbol) });
  if (e.op !== "add" || !isSymbol(e.symbol)) return "That change was not understood.";
  if (s.stocks.includes(e.symbol)) return `${e.symbol.replace(/\.(NS|BO)$/, "")} is already in ${s.name}.`;
  return s.stocks.length >= MOST.stocks ? `A sector holds at most ${MOST.stocks} stocks.` : swap({ ...s, stocks: [...s.stocks, e.symbol] });
}
/** A list read from the browser, or null if it cannot be used. */
export function readList(text: string | null): Sector[] | null {
  try { const x = JSON.parse(text ?? "null"); return Array.isArray(x) && x.every(s => typeof s?.name === "string" && Array.isArray(s.stocks) && s.stocks.every(isSymbol)) ? x : null; } catch { return null; }
}
