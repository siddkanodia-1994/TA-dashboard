"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createChart, createSeriesMarkers, createTextWatermark, CandlestickSeries, LineSeries, LineStyle } from "lightweight-charts";
import { DemarkMarks } from "./demark-marks";
import { ZoneBands } from "./zone-bands";
import { day, signed } from "@/lib/explain";
import { AXIS_PART, closeScale, EDGE, HEIGHT, nearLevels, roomBelow, RSI_PART, scaleBelow } from "@/lib/levels-chart";
import type { Analysis, BigChart, DemarkLevels, PatternView, RsiView, ZonesView } from "@/lib/analyze";

export type View = "waves" | "demark" | "patterns" | "rsi";
type Props = { data: Pick<Analysis["charts"]["daily"], "bars" | "rsi"> & Partial<Analysis["charts"]["daily"]>; /** Equal percentage moves are drawn at equal height. */ log: boolean; /** One line at the average of each zone, not a band. */ single?: boolean; /** Drawn in place of the 20, 50 and 200 period averages. */ averages?: { color: string; points: { time: string; value: number }[] }[]; view: View; /** What one candle covers, for the name of the RSI panel. */ tf: "daily" | "weekly" | "monthly"; /** The DeMark signal whose levels are drawn. */ plan: DemarkLevels; pattern: PatternView | null; /** Support and resistance to shade in the Patterns view. */ zones: ZonesView["list"]; divergence: RsiView["list"][number] | null; trendline: RsiView["trendline"]; /** Bars covered by the Elliott count, or 0. */ waveBars: number; /** The bigger count, when it is the one shown. */ big: BigChart; levels: { price: number; label: string; color: string; solid?: boolean }[]; /** Bars in view at first, in place of the usual number. */ open?: number; /** Height of the Levels chart in pixels. */ tall?: number; /** Most pixels added below the Levels chart to show lower candles, with the levels left where they are. */ below?: number; /** Marks the Levels chart, which is short and zoomed in on the levels. Shows the prices of the candle under the cursor in a box, and names what one candle covers. */ priceBox?: "daily" | "weekly" | "monthly" };
const exact = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export default function Chart({ data, view, tf, plan, pattern, zones, divergence, trendline, waveBars, big, levels, log, single = false, averages: own, open, tall = HEIGHT, below = 0, priceBox }: Props) {
  const ref = useRef<HTMLDivElement>(null), [at, setAt] = useState<{ i: number; x: number; y: number } | null>(null);
  const base = view === "rsi" ? 600 : priceBox ? tall : 520, pane = base - AXIS_PART - RSI_PART;
  const must = useMemo(() => [data.bars.at(-1)?.close ?? 0, ...zones.flatMap(z => [z.lo, z.hi]), ...levels.map(l => l.price)].filter(p => p > 0), [data, zones, levels]);
  // Room for the candles of the opening view that fall off the bottom.
  const extra = useMemo(() => {
    const n = data.bars.length; if (!priceBox || !below || !n) return 0;
    const from = Math.max(0, n - (open ?? n)), r = closeScale(data.bars, must, { from, to: n });
    return r ? Math.min(below, roomBelow(r, Math.min(...data.bars.slice(from).map(b => b.low)), pane, log)) : 0;
  }, [data, must, open, below, pane, log, priceBox]);
  const height = base + extra, added = useRef(extra), pixels = useRef(height), share = useRef<(() => void) | null>(null);
  // A new height only resizes the chart, so it keeps the days it was dragged to.
  useEffect(() => { pixels.current = height; added.current = extra; share.current?.(); }, [height, extra]);
  useEffect(() => {
    if (!ref.current) return;
    const chart = createChart(ref.current, {
      autoSize: true, layout: { background: { color: "#ffffff" }, textColor: "#66686d", panes: { separatorColor: "#e3e3df" } },
      grid: { vertLines: { color: "#f0f0ec" }, horzLines: { color: "#f0f0ec" } }, rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, minBarSpacing: 0.2 },
    });
    const candles = chart.addSeries(CandlestickSeries, { upColor: "#3a9d68", downColor: "#c9554d", borderVisible: false, wickUpColor: "#3a9d68", wickDownColor: "#c9554d" });
    candles.setData(data.bars as any); candles.priceScale().applyOptions({ mode: log ? 1 : 0 });
    const line = (d: any[], color: string, width: 1 | 2 | 3 = 1, pane = 0) => {
      const s = chart.addSeries(LineSeries, { color, lineWidth: width, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }, pane);
      s.setData(d); return s;
    };
    const averages = own ? own.map(a => line(a.points, a.color)) : [line(data.sma20 ?? [], "#9aa0a6"), line(data.sma50 ?? [], "#2456c7"), line(data.sma200 ?? [], "#8a4fbf")];
    // A distant average would squeeze the bars and their counts, so it does not set the scale here.
    if (view === "demark" || priceBox) averages.forEach(s => s.applyOptions({ autoscaleInfoProvider: () => null }));
    if (priceBox) candles.priceScale().applyOptions({ scaleMargins: { top: EDGE, bottom: EDGE } });
    const wide = ref.current.clientWidth - 70, narrow = wide <= 500;
    // Keep a drawing's own levels in view.
    const keep = (all: number[]) => { const v = all.filter(x => x > 0); candles.applyOptions({ autoscaleInfoProvider: (base: () => any) => {
      const a = base();
      if (a?.priceRange) a.priceRange = { minValue: Math.min(a.priceRange.minValue, ...v), maxValue: Math.max(a.priceRange.maxValue, ...v) };
      return a;
    } }); };
    // A long history has more days than the chart has pixels, and zooming out should still reach all of it.
    chart.timeScale().applyOptions({ minBarSpacing: Math.min(0.2, wide / data.bars.length) });
    if (view === "waves" && big) {
      const draw = (points: { time: string; value: number; label: string }[], color: string, width: 1 | 2 | 3, style = LineStyle.Solid, prices = true) => {
        const shown = points.filter(p => p.time >= data.bars[0].time); if (shown.length < 2) return;
        const w = line(shown.map(p => ({ time: p.time, value: p.value })), color, width); w.applyOptions({ lineStyle: style });
        const marks = shown.map((p, k) => ({ p, high: p.value > (shown[k - 1] ?? shown[k + 1]).value })).filter(m => m.p.label);
        createSeriesMarkers(w, marks.map(({ p, high }) => ({ time: p.time, position: high ? "aboveBar" : "belowBar", color, shape: "circle", size: 0.4, text: prices ? `${p.label} ${p.value.toFixed(p.value < 100 ? 1 : 0)}` : p.label }) as any));
      };
      draw(big.prior, "#b3513c", 2); draw(big.priorInner, "#b3513c", 1, LineStyle.Dotted);
      // The end of each inner leg is already labelled by the main line.
      const inner = (l: typeof big.main) => l.map((p, k) => (k === l.length - 1 ? { ...p, label: "" } : p));
      draw(inner(big.insideOne), "#7f9cc9", 1, LineStyle.Dotted); draw(inner(big.insideTwo), "#d98200", 1, LineStyle.Dashed);
      // The correction's waves sit close together, so they carry letters only. Where C is also the end of the main count, that label names both.
      const abc = big.correction?.points ?? [], ends = abc.at(-1), shared = (p: { time: string }) => !!ends && big.main.some(m => m.time === ends.time) && p.time === ends.time;
      draw(abc.map(p => (shared(p) ? { ...p, label: "" } : p)), "#d98200", 2, LineStyle.Dashed, false);
      draw(inner(big.insideThree), "#7f9cc9", 1, LineStyle.Dotted); draw(inner(big.insideFour), "#d98200", 1, LineStyle.Dashed);
      draw(big.main.map((p, k) => (!k ? { ...p, label: "" } : shared(p) ? { ...p, label: `${p.label} ${ends!.label[0]}` } : p)), "#2456c7", 3);
      keep(levels.map(l => l.price));
    } else if (view === "waves" && data.waves?.length) {
      if (waveBars) keep(levels.map(l => l.price));
      const w = line(data.waves!.map(p => ({ time: p.time, value: p.value })), "#d98200", 2);
      createSeriesMarkers(w, data.waves!.map((p, k) => {
        const prev = data.waves![k - 1]?.value ?? data.waves![k + 1]?.value;
        const high = p.value > (prev ?? p.value);
        return { time: p.time, position: high ? "aboveBar" : "belowBar", color: "#d98200", shape: "circle", text: p.label, size: 0.5 } as any;
      }));
    }
    if (view === "demark") {
      candles.attachPrimitive(new DemarkMarks(data.demark ?? [], data.bars, plan?.fired ? { time: plan.fired, side: plan.side } : null));
      keep(levels.map(l => l.price));
    }
    const study = view === "rsi", drawn = study ? divergence : null, tone = drawn?.side === "up" ? "#137a43" : "#b3261e";
    if (drawn) {
      line(drawn.points.map(p => ({ time: p.time, value: p.price })), tone, 3);
      const at = drawn.side === "up" ? "belowBar" : "aboveBar";
      const marks: any[] = drawn.points.map((p, k) => ({ time: p.time, position: at, color: tone, shape: "circle", size: 0.6, text: `${drawn.side === "up" ? "Low" : "High"} ${k + 1}` }));
      if (drawn.fired) marks.push({ time: drawn.fired, position: drawn.side === "up" ? "belowBar" : "aboveBar", color: "#2456c7", shape: drawn.side === "up" ? "arrowUp" : "arrowDown", text: "Trigger" });
      createSeriesMarkers(candles, marks.sort((a, b) => a.time.localeCompare(b.time)));
      keep([drawn.trigger, drawn.stop, ...drawn.targets]);
    }
    const last = data.bars[data.bars.length - 1].close, near = nearLevels(zones);
    if (view === "patterns" && zones.length) {
      candles.attachPrimitive(new ZoneBands(zones, data.bars[data.bars.length - 1].time, narrow, single));
      if (!pattern) keep([last, ...near, ...levels.map(l => l.price)]);
    }
    if (priceBox) candles.applyOptions({ autoscaleInfoProvider: (base: () => any) => {
      const view = chart.timeScale().getVisibleLogicalRange(), a = base(), range = view && closeScale(data.bars, must, view);
      // Scrolled back, the scale follows the candles in view and needs no room below.
      if (a && range) a.priceRange = view.to >= data.bars.length - 1 ? scaleBelow(range, pixels.current - added.current - AXIS_PART - RSI_PART, added.current, log) : range; return a;
    } });
    // Pattern lines are straight in rupees, so on a log scale they are drawn bar by bar, or they would miss the prices the rules use.
    const straight = (l: { time: string; value: number }[]) => !log || l.length < 2 ? l : l.flatMap((p, k) => {
      const next = l[k + 1], a = data.bars.findIndex(b => b.time === p.time), z = next ? data.bars.findIndex(b => b.time === next.time) : -1; if (a < 0 || z <= a) return [p];
      return data.bars.slice(a, z).map((b, j) => ({ time: b.time, value: p.value + ((next.value - p.value) * j) / (z - a) }));
    }).filter(p => p.value > 0);
    if (view === "patterns" && pattern) {
      const color = pattern.side === "up" ? "#137a43" : "#b3261e", from = data.bars[0].time;
      pattern.outline.forEach(l => line(straight(l.filter(p => p.time >= from)), color, 3));
      line(straight(pattern.line.filter(p => p.time >= from)), color, 2).applyOptions({ lineStyle: LineStyle.Dashed });
      const marks: any[] = pattern.points.map(p => ({ time: p.time, position: p.high ? "aboveBar" : "belowBar", color, shape: "circle", size: 0.6, text: p.label }));
      if (pattern.breakout) marks.push({ time: pattern.breakout, position: pattern.side === "up" ? "aboveBar" : "belowBar", color: "#2456c7", shape: pattern.side === "up" ? "arrowUp" : "arrowDown", text: pattern.side === "up" ? "Breakout" : "Breakdown" });
      keep([pattern.level, pattern.stop, ...pattern.targets]);
      createSeriesMarkers(candles, marks.filter(m => m.time >= from).sort((a, b) => a.time.localeCompare(b.time)));
    }
    levels.forEach(l => candles.createPriceLine({ price: l.price, color: l.color, lineStyle: l.solid ? LineStyle.Solid : LineStyle.Dashed, lineWidth: view === "demark" ? 2 : 1, title: (view === "demark" || view === "patterns") && narrow ? l.label.split(/[:(+-]/)[0].trim() : l.label }));
    line(data.rsi, "#444", 1, 1);
    const r = chart.addSeries(LineSeries, { color: "transparent", priceLineVisible: false, lastValueVisible: false }, 1);
    r.setData(data.rsi);
    chart.priceScale("right", 1).applyOptions({ mode: 0, scaleMargins: { top: 0.1, bottom: 0.05 } }); // RSI stays linear
    [30, 70].forEach(v => r.createPriceLine({ price: v, color: "#bbb", lineStyle: LineStyle.Dotted, lineWidth: 1 }));
    // Room above 70 and below 30 for the panel's name. Axis numbers next to the 70 and 30 tags are left out, because they covered each other.
    r.applyOptions({ autoscaleInfoProvider: (base: () => any) => { const a = base(); if (a?.priceRange) a.priceRange = { minValue: Math.min(15, a.priceRange.minValue), maxValue: Math.max(90, a.priceRange.maxValue) }; return a; } });
    const number = (v: number) => (Number.isInteger(v) ? `${v}` : v.toFixed(1)), clear = study ? 6 : 15;
    chart.panes()[1].getSeries().forEach(x => x.applyOptions({ priceFormat: { type: "custom", minMove: 0.1, formatter: number, tickmarksFormatter: (all: number[]) => all.map(v => { const t = Math.round(v * 10) / 10; return t < 0 || t > 100 || Math.abs(t - 70) < clear || Math.abs(t - 30) < clear ? "" : number(t); }) } as any }));
    createTextWatermark(chart.panes()[1], { horzAlign: "left", vertAlign: "top", lines: [{ text: `RSI (14 ${{ daily: "days", weekly: "weeks", monthly: "months" }[tf]})`, color: "#33353a", fontSize: 12, fontStyle: "600" }] });
    if (study) {
      r.createPriceLine({ price: 50, color: "#ddd", lineStyle: LineStyle.Dotted, lineWidth: 1, axisLabelVisible: false });
      if (trendline.length) line(trendline, "#2456c7", 1, 1).applyOptions({ lineStyle: LineStyle.Dashed });
      if (drawn) {
        line(drawn.points.map(p => ({ time: p.time, value: p.rsi })), tone, 3, 1);
        createSeriesMarkers(r, drawn.points.map(p => ({ time: p.time, position: drawn.side === "up" ? "belowBar" : "aboveBar", color: tone, shape: "circle", size: 0.6, text: p.rsi.toFixed(0) }) as any));
      }
    }
    chart.panes()[0].setStretchFactor(study ? 3 : 4); chart.panes()[1]?.setStretchFactor(study ? 2 : 1);
    if (priceBox) { share.current = () => { chart.panes()[0].setStretchFactor(pixels.current - AXIS_PART - RSI_PART); chart.panes()[1]?.setStretchFactor(RSI_PART); candles.priceScale().applyOptions({ autoScale: true }); }; share.current(); }
    const n = data.bars.length;
    // Level names sit on the right edge, so a long count needs empty space there or they cover its latest waves.
    const room = view === "waves" && big ? Math.max(25, Math.round(waveBars * Math.min(0.5, 170 / (ref.current!.clientWidth - 70)))) : 25;
    if (view === "demark") {
      // Fewer, wider bars than the other views, so each number has its own space, plus empty bars under the level names.
      // The view reaches back to the last completed 9 or 13 if the numbers stay readable, because runs that broke early are not drawn.
      const room = Math.min(170, wide * 0.4), last = data.demark?.findLast(m => !m.plus && (m.n === 13 || (m.kind === "setup" && m.n === 9))), since = last ? n - data.bars.findIndex(b => b.time === last.time) + 12 : 0;
      const usual = (wide - room) / (narrow ? 6 : 10), most = (wide - room) / 6, wanted = Math.max(since, plan ? plan.bars + 12 : 0);
      const shown = Math.round(wanted > usual && wanted <= most ? wanted : usual), gap = Math.round((shown * room) / (wide - room));
      // Scrolling the page over the chart used to zoom it out until the 1 to 8 vanished. Zoom is now on the date axis only, and stops while they still fit.
      chart.applyOptions({ handleScale: { mouseWheel: false }, timeScale: { minBarSpacing: 5 } });
      chart.timeScale().setVisibleLogicalRange({ from: n - shown, to: n + gap });
    } else {
      if (view === "patterns") chart.applyOptions({ handleScale: { mouseWheel: false } });
      const phone = view === "patterns" && narrow, shown = open ?? Math.max(phone ? 80 : 160, view === "patterns" ? Math.max(pattern ? pattern.bars + 20 : 0, zones.length && !phone ? 250 : 0) : 0, drawn ? drawn.bars + 20 : 0, view === "waves" ? Math.min(waveBars + 15, n) : 0);
      // Zone names need their own space beside the level names.
      const names = view === "patterns" && zones.length ? Math.min((narrow ? 95 : 205) + (levels.length ? (narrow ? 75 : 125) : 0), wide * (narrow ? 0.55 : 0.45)) : 0, after = Math.round((shown * names) / (wide - names));
      chart.timeScale().setVisibleLogicalRange({ from: n - shown, to: n + Math.max(after, (view === "patterns" && pattern) || (view === "waves" && waveBars > 0) || (drawn && levels.length) ? (phone ? 0 : room) : 5) });
    }
    if (priceBox) chart.subscribeCrosshairMove(e => {
      const i = e.time && e.point && !e.paneIndex ? data.bars.findIndex(b => b.time === e.time) : -1;
      setAt(i < 0 ? null : { i, x: e.point!.x, y: e.point!.y });
    });
    return () => { setAt(null); share.current = null; chart.remove(); };
  }, [data, view, tf, plan, pattern, zones, divergence, trendline, waveBars, big, levels, log, single, own, open, priceBox]);
  const box = <div ref={ref} style={{ height }} />; if (!priceBox) return box;
  const seen = at && data.bars[at.i], before = seen && data.bars[at.i - 1], width = ref.current?.clientWidth ?? 0;
  return <div style={{ position: "relative" }}>{box}
    {seen && <dl className="readout" style={{ top: Math.max(0, at.y - 60), ...(at.x > width / 2 ? { right: width - at.x + 12 } : { left: at.x + 12 }) }}>
      <dt className="head">{priceBox === "monthly" ? new Date(seen.time).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }) : `${priceBox === "weekly" ? "Week of " : ""}${day(seen.time)}`}</dt>
      {([["Open", seen.open], ["High", seen.high], ["Low", seen.low], ["Close", seen.close]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{exact(v)}</dd></div>)}
      {before && <div><dt>Change</dt><dd className={seen.close >= before.close ? "up" : "dn"}>{signed((seen.close / before.close - 1) * 100)}</dd></div>}
    </dl>}
  </div>;
}
