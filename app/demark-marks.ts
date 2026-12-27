import type { ISeriesPrimitive, IPrimitivePaneView, SeriesAttachedParameter, Time } from "lightweight-charts";

export type CountMark = { time: string; n: number; side: "buy" | "sell"; kind: "setup" | "countdown"; plus: boolean };
type Bar = { time: string; high: number; low: number };
type Box = { x0: number; x1: number; y0: number; y1: number };
const GREEN = "#137a43", RED = "#b3261e", BLUE = "#2456c7";
/** Below this many pixels per bar the 1 to 8 cannot be read, so only the 9s and 13s are drawn. */
const TIGHT = 4;

/**
 * Draws the DeMark counts: buys under the bars, sells above them. The library's own markers are too small to read and
 * print over each other, so a number that would touch another is moved further from the price here.
 */
export class DemarkMarks implements ISeriesPrimitive<Time> {
  private at: SeriesAttachedParameter<Time> | null = null;
  private bars: Map<string, Bar>;
  private views: IPrimitivePaneView[];
  constructor(private marks: CountMark[], bars: Bar[], private trigger: { time: string; side: "buy" | "sell" } | null) {
    this.bars = new Map(bars.map(b => [b.time, b]));
    // Setup counts first, so they stay next to their bars and countdown counts move out.
    this.marks = marks.filter(m => m.kind === "setup" || m.n >= 8).sort((a, b) => a.time.localeCompare(b.time) || (a.kind === "setup" ? 0 : 1) - (b.kind === "setup" ? 0 : 1));
    this.views = [{ zOrder: () => "top", renderer: () => ({ draw: target => target.useMediaCoordinateSpace(({ context, mediaSize }) => this.draw(context, mediaSize.width)) }) }];
  }
  attached(p: SeriesAttachedParameter<Time>) { this.at = p; }
  detached() { this.at = null; }
  paneViews() { return this.views; }
  /** Room for the numbers above the highest bar and below the lowest one. */
  autoscaleInfo() { return { priceRange: null as any, margins: { above: 34, below: 34 } }; }
  private draw(c: CanvasRenderingContext2D, width: number) {
    if (!this.at) return;
    const scale = this.at.chart.timeScale(), series = this.at.series, tight = scale.options().barSpacing < TIGHT;
    const taken: Record<"buy" | "sell", Box[]> = { buy: [], sell: [] };
    /** Centre of a w by h box beside the bar, clear of the boxes already placed on that side. */
    const place = (time: string, side: "buy" | "sell", w: number, h: number) => {
      const b = this.bars.get(time), x = b ? scale.timeToCoordinate(time as Time) : null;
      const edge = b && series.priceToCoordinate(side === "buy" ? b.low : b.high);
      if (x == null || edge == null || x < -20 || x > width + 20) return null;
      const way = side === "buy" ? 1 : -1; let y = edge + way * (h / 2 + 4);
      for (;;) {
        const hit = taken[side].find(t => t.x0 < x + w / 2 && t.x1 > x - w / 2 && t.y0 < y + h / 2 && t.y1 > y - h / 2);
        if (!hit) break;
        y = way > 0 ? hit.y1 + h / 2 + 0.5 : hit.y0 - h / 2 - 0.5;
      }
      taken[side].push({ x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 });
      return { x, y };
    };
    c.save(); c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round";
    const font = (px: number) => { c.font = `700 ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`; };
    for (const m of this.marks) {
      const color = m.kind === "countdown" ? BLUE : m.side === "buy" ? GREEN : RED, text = m.plus ? "+" : String(m.n);
      if (!m.plus && (m.n === 13 || (m.kind === "setup" && m.n === 9))) {
        const r = m.n === 13 ? 11 : 10, p = place(m.time, m.side, 2 * r, 2 * r); if (!p) continue;
        c.beginPath(); c.arc(p.x, p.y, r, 0, 2 * Math.PI); c.fillStyle = color; c.fill();
        font(m.n === 13 ? 12 : 13); c.fillStyle = "#fff"; c.fillText(text, p.x, p.y + 0.5);
      } else if (!tight) {
        font(m.kind === "setup" ? 13 : 11);
        const p = place(m.time, m.side, c.measureText(text).width + 1, 13); if (!p) continue;
        // A white edge keeps the number readable over averages and wicks.
        c.lineWidth = 3; c.strokeStyle = "#fff"; c.strokeText(text, p.x, p.y); c.fillStyle = color; c.fillText(text, p.x, p.y);
      }
    }
    if (this.trigger) {
      // On the far side of the bar, away from its own count.
      const up = this.trigger.side === "buy", text = up ? "▲ Triggered" : "▼ Triggered"; font(11);
      const w = c.measureText(text).width + 12, p = place(this.trigger.time, up ? "sell" : "buy", w, 18);
      if (p) { c.fillStyle = up ? GREEN : RED; c.beginPath(); c.roundRect(p.x - w / 2, p.y - 9, w, 18, 4); c.fill(); c.fillStyle = "#fff"; c.fillText(text, p.x, p.y + 0.5); }
    }
    c.restore();
  }
}
