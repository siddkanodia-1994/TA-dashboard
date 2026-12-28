import { Bar, weekly } from "./indicators";
import { Point, DAILY_SWING, WEEKLY_SWING, RETRACE } from "./elliott";
import { Big, bigPicture, BIG_LEAST, BIG_WINDOW } from "./bigpicture";
// Smaller waves are parts of larger ones, so the weekly count is read first and the daily count has to fit inside it.
// The daily count is never forced: if no valid daily count fits, both are shown and the conflict is stated.
/**
 * "fits": the daily chart's own count already agrees. "refitted": its own count did not, and a valid one from the weekly turning point does.
 * "conflict": no valid daily count fits. "unclear": the weekly count has no finished wave to fit into.
 */
export type Fit = "fits" | "refitted" | "conflict" | "unclear";
/** `at` is the end of the weekly correction the daily count has to respect. `five` is true when the move into it has five waves, which a correction cannot have. */
export type Nested = { big: Big | null; fit: Fit; at: Point | null; wave: "(2)" | "(4)" | null; five: boolean; /** Direction of the weekly count. */ week: "up" | "down" | null };
const DAY = 864e5;
export function nestDaily(D: Bar[], W: Bar[], week: Big | null): Nested {
  const own = bigPicture(D, DAILY_SWING, BIG_WINDOW.daily, BIG_LEAST.daily);
  const end = week?.four ?? week?.two ?? null, from = week?.four ? week.three : week?.one ?? null;
  if (!own || !week || !end || !from || week.stage === "deep") return { big: own, fit: "unclear", at: null, wave: null, five: false, week: week?.dir ?? null };
  // The daily bar on which a weekly high or low was made.
  const daily = (x: Point): Point | null => {
    const t = Date.parse(W[x.i].d), i = D.findIndex(b => { const d = Date.parse(b.d) - t; return d >= 0 && d < 7 * DAY && (b.h === x.p || b.l === x.p); });
    return i < 0 ? null : { i, p: x.p, label: "" };
  };
  const at = daily(end), start = daily(from), wave = week.four ? "(4)" as const : "(2)" as const, open = week.stage === "wave 2" || week.stage === "wave 4";
  if (!at || !start) return { big: own, fit: "unclear", at: null, wave: null, five: false, week: week?.dir ?? null };
  const points = [own.start, own.origin, own.one, own.two, own.three, own.four];
  // A correction never has only five waves, so five waves into this point mean the weekly wave is probably not finished.
  const five = (b: Big) => b.origin.i === at.i && b.prior.kind === "five" && b.prior.form === "impulse";
  if (!open && five(own)) return { big: own, fit: "conflict", at, wave, five: true, week: week.dir };
  // While the weekly correction may still be running, the daily count may point either way.
  if (points.some(x => x && x.i === at.i) && (open || own.dir === week.dir)) return { big: own, fit: "fits", at, wave, five: false, week: week.dir };
  const read = (origin: Point, prior?: Big["prior"]) => bigPicture(D, DAILY_SWING, BIG_WINDOW.daily, BIG_LEAST.daily, { start, origin, prior }), s = week.dir === "up" ? 1 : -1;
  let big = read(at);
  if (!big || five(big)) return { big: own, fit: "conflict", at, wave, five: big != null, week: week.dir };
  // Price came back almost to the same point: the correction went sideways and ended there instead.
  if (big.stage === "deep" && big.one && big.two && big.back > RETRACE[1]) {
    const { one, two } = big, b = Math.abs(one.p - at.p) / Math.abs(start.p - at.p);
    const later = b >= 0.382 && (two.p - at.p) * s >= 0 ? read({ ...two, label: "" }, { kind: "three", form: b >= 0.9 ? "regular flat" : "wxy", points: [at, one, two].map((x, k) => ({ i: x.i, p: x.p, label: (b >= 0.9 ? "ABC" : "WXY")[k] })) }) : null;
    if (later && later.stage !== "deep") big = later;
  }
  return { big, fit: "refitted", at, wave, five: false, week: week.dir };
}
/** Both readings as the stock page shows them. The page and any list of stocks should call this. `W`: weekly bars of the full history, which goes back further than `D`. */
export function dailyReading(D: Bar[], W = weekly(D)): { daily: Nested; week: Big | null } {
  const week = bigPicture(W, WEEKLY_SWING, BIG_WINDOW.weekly, BIG_LEAST.weekly);
  return { daily: nestDaily(D, W, week), week };
}
