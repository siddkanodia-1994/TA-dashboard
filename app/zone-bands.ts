import type { ISeriesPrimitive, IPrimitivePaneView, SeriesAttachedParameter, Time } from "lightweight-charts";
import type { ZonesView } from "@/lib/analyze";

type Zone = ZonesView["list"][number];
const rupees = (x: number) => "₹" + x.toLocaleString("en-IN", { minimumFractionDigits: x < 100 ? 2 : 0, maximumFractionDigits: x < 100 ? 2 : 0 });
const RGB = { support: "36,110,120", resistance: "176,108,20", "at price": "110,112,118" };
/** Shades support and resistance behind the candles, from the first turn in each zone to the right edge, with a dot at every turn. With `single`, one line at the average price of the turns takes the place of the band. */
export class ZoneBands implements ISeriesPrimitive<Time> {
  private at: SeriesAttachedParameter<Time> | null = null;
  private views: IPrimitivePaneView[];
  constructor(private zones: Zone[], private lastBar: string, private short: boolean, private single = false) {
    // Bands sit behind the candles. Their names are drawn on top, so level lines do not strike through the prices.
    this.views = (["bottom", "top"] as const).map(layer => ({ zOrder: () => layer, renderer: () => ({ draw: target => target.useMediaCoordinateSpace(({ context, mediaSize }) => this.draw(context, mediaSize.width, layer === "top")) }) }));
  }
  attached(p: SeriesAttachedParameter<Time>) { this.at = p; }
  detached() { this.at = null; }
  paneViews() { return this.views; }
  private draw(c: CanvasRenderingContext2D, width: number, names: boolean) {
    if (!this.at) return;
    const time = this.at.chart.timeScale(), series = this.at.series; c.save(); c.font = '600 11px system-ui, -apple-system, "Segoe UI", sans-serif'; c.textBaseline = "middle";
    for (const z of this.zones) {
      const a = series.priceToCoordinate(this.single ? z.average : z.hi), b = series.priceToCoordinate(this.single ? z.average : z.lo); if (a == null || b == null) continue;
      const h = this.single ? 1.5 : Math.max(3, b - a), y = (a + b) / 2, x = Math.max(0, time.timeToCoordinate(z.touches[0].time as Time) ?? 0), rgb = RGB[z.role];
      if (!names) {
        c.fillStyle = `rgba(${rgb},${this.single ? 0.75 : z.touches.length > 1 ? 0.16 : 0.08})`; c.fillRect(x, y - h / 2, width - x, h);
        c.fillStyle = `rgba(${rgb},0.9)`;
        for (const t of z.touches) { const tx = time.timeToCoordinate(t.time as Time), ty = series.priceToCoordinate(t.value); if (tx != null && ty != null) { c.beginPath(); c.arc(tx, ty, 2.5, 0, 2 * Math.PI); c.fill(); } }
        continue;
      }
      // The names sit in the empty space after the last bar, clear of the candles.
      const name = z.role === "at price" ? "Zone" : z.role === "support" ? "Support" : "Resistance";
      const lo = rupees(this.single ? z.average : z.lo), hi = rupees(this.single ? z.average : z.hi), price = lo === hi ? lo : `${lo}–${hi.slice(1)}`;
      const text = this.short ? `${name[0]} ${price.slice(1)}` : `${name} ${price}${z.touches.length > 1 ? ` ×${z.touches.length}` : ""}`;
      const end = time.timeToCoordinate(this.lastBar as Time); if (end == null || end > width) continue;
      // Clear of the pattern's own point labels, which hang past the last bar.
      const left = end + (this.short ? 8 : 36);
      c.fillStyle = "rgba(255,255,255,0.92)"; c.fillRect(left - 3, y - 7, c.measureText(text).width + 6, 14);
      c.fillStyle = `rgb(${rgb})`; c.fillText(text, left, y);
    }
    c.restore();
  }
}
