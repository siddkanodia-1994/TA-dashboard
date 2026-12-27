import { Bar } from "./indicators";
export type Mark = { i: number; n: number; kind: "setup" | "countdown"; side: "buy" | "sell" };
export type DeMark = {
  marks: Mark[]; buySetup: number; sellSetup: number;
  /** c8 is the close of count 8, which the 13 must reach. A bar fully beyond tdst cancels the countdown. */
  countdown: { side: "buy" | "sell"; n: number; c8: number; tdst: number } | null;
  tdstSupport: number | null; tdstResistance: number | null;
  events: { name: string; i: number; stop: number | null }[];
};
export function demark(B: Bar[]): DeMark {
  const n = B.length, C = B.map(b => b.c);
  const TH = (j: number) => Math.max(B[j].h, j ? C[j - 1] : B[j].h);
  const TL = (j: number) => Math.min(B[j].l, j ? C[j - 1] : B[j].l);
  let bs = 0, ss = 0, sup: number | null = null, res: number | null = null;
  let runB: number[] = [], runS: number[] = [];
  let cd: { side: "buy" | "sell"; n: number; c8: number; tdst: number; lo: number } | null = null;
  const marks: Mark[] = [], events: DeMark["events"] = [];
  for (let i = 4; i < n; i++) {
    bs = C[i] < C[i - 4] ? bs + 1 : 0; ss = C[i] > C[i - 4] ? ss + 1 : 0;
    if (bs === 1) runB = []; if (ss === 1) runS = [];
    if (bs >= 1 && bs <= 9) runB.push(i); if (ss >= 1 && ss <= 9) runS.push(i);
    for (const [side, run, count] of [["buy", runB, bs], ["sell", runS, ss]] as const) {
      if (count !== 9) continue;
      run.forEach((j, k) => marks.push({ i: j, n: k + 1, kind: "setup", side }));
      const tdst = side === "buy" ? Math.max(...run.map(TH)) : Math.min(...run.map(TL));
      if (side === "buy") res = tdst; else sup = tdst;
      const lo = Math.min(...B.slice(i - 8, i + 1).map(b => b.l));
      events.push(side === "buy" ? { name: "DeMark buy 9", i, stop: lo } : { name: "DeMark sell 9", i, stop: null });
      cd = { side, n: 0, c8: 0, tdst, lo };
    }
    if (cd) {
      cd.lo = Math.min(cd.lo, B[i].l);
      const buy = cd.side === "buy";
      if (buy ? TL(i) > cd.tdst : TH(i) < cd.tdst) cd = null;
      else if (buy ? C[i] <= B[i - 2].l : C[i] >= B[i - 2].h) {
        if (cd.n === 12) {
          if (buy ? B[i].l <= cd.c8 : B[i].h >= cd.c8) {
            marks.push({ i, n: 13, kind: "countdown", side: cd.side });
            events.push({ name: buy ? "DeMark buy 13" : "DeMark sell 13", i, stop: buy ? cd.lo : null });
            cd = null;
          }
        } else { cd.n++; if (cd.n === 8) cd.c8 = C[i]; marks.push({ i, n: cd.n, kind: "countdown", side: cd.side }); }
      }
    }
  }
  if (bs > 0 && bs < 9) runB.forEach((j, k) => marks.push({ i: j, n: k + 1, kind: "setup", side: "buy" }));
  if (ss > 0 && ss < 9) runS.forEach((j, k) => marks.push({ i: j, n: k + 1, kind: "setup", side: "sell" }));
  return { marks, buySetup: bs, sellSetup: ss, countdown: cd ? { side: cd.side, n: cd.n, c8: cd.c8, tdst: cd.tdst } : null, tdstSupport: sup, tdstResistance: res, events };
}
