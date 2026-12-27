import type { ISeriesPrimitive, IPrimitivePaneView, SeriesAttachedParameter, Time } from "lightweight-charts";
import type { ZonesView } from "@/lib/analyze";

type Zone = ZonesView["list"][number];
const RGB = { support: "36,110,120", resistance: "176,108,20", "at price": "110,112,118" };
/** Shades support and resistance behind the candles, from the first turn in each zone to the right edge, with a dot at every turn. */
export class ZoneBands implements ISeriesPrimitive<Time> {
  private at: SeriesAttachedParameter<Time> | null = null;
  private views: IPrimitivePaneView[];
  constructor(private zones: Zone[], private lastBar: string, private short: boolean) {
    this.views = [{ zOrder: () => "bottom", renderer: () => ({ draw: target => target.useMediaCoordinateSpace(({ context, mediaSize }) => this.draw(context, mediaSize.width)) }) }];
  }
  attached(p: SeriesAttachedParameter<Time>) { this.at = p; }
  detached() { this.at = null; }
  paneViews() { return this.views; }
  private draw(c: CanvasRenderingContext2D, width: number) {
    if (!this.at) return;
    const time = this.at.chart.timeScale(), series = this.at.series; c.save(); c.font = '600 11px system-ui, -apple-system, "Segoe UI", sans-serif'; c.textBaseline = "middle";
    for (const z of this.zones) {
      const a = series.priceToCoordinate(z.hi), b = series.priceToCoordinate(z.lo); if (a == null || b == null) continue;
      const h = Math.max(3, b - a), y = (a + b) / 2, x = Math.max(0, time.timeToCoordinate(z.touches[0].time as Time) ?? 0), rgb = RGB[z.role];
      c.fillStyle = `rgba(${rgb},${z.touches.length > 1 ? 0.16 : 0.08})`; c.fillRect(x, y - h / 2, width - x, h);
      c.fillStyle = `rgba(${rgb},0.9)`;
      for (const t of z.touches) { const tx = time.timeToCoordinate(t.time as Time), ty = series.priceToCoordinate(t.value); if (tx != null && ty != null) { c.beginPath(); c.arc(tx, ty, 2.5, 0, 2 * Math.PI); c.fill(); } }
      // The names sit in the empty space after the last bar, clear of the candles.
      const name = z.role === "at price" ? "Zone" : z.role === "support" ? "Support" : "Resistance", text = `${this.short ? name[0] : name}${z.touches.length > 1 ? ` ×${z.touches.length}` : ""}`;
      const end = time.timeToCoordinate(this.lastBar as Time); if (end == null || end > width) continue;
      c.lineWidth = 3; c.strokeStyle = "rgba(255,255,255,0.85)"; c.strokeText(text, end + 8, y); c.fillText(text, end + 8, y);
    }
    c.restore();
  }
}
