// Names for Elliott shapes, from the wave prices alone. `v` holds the start and the end of each wave, turned so that the first wave rises.
// Sources: Frost and Prechter's rules for flats, triangles, diagonals and combinations. The tolerances are ours.
const sizes = (v: number[]) => v.slice(1).map((x, k) => Math.abs(x - v[k]));
export type FlatKind = "regular" | "expanded" | "running";
/** A-B-C in which B gives back at least 90% of A. */
export function flatKind(v: number[]): FlatKind | null {
  const a = v[1] - v[0], r = (v[1] - v[2]) / a;
  if (!(v.length === 4 && a > 0 && r >= 0.9 && r <= 2 && v[3] > v[2])) return null;
  if (r <= 1.05) return v[3] >= v[1] - 0.1 * a ? "regular" : null;
  return v[3] > v[1] ? "expanded" : v[3] > v[0] ? "running" : null;
}
export type TriangleKind = "contracting" | "running" | "ascending" | "descending" | "expanding";
/** Five overlapping waves A-B-C-D-E. `rising` tells whether wave A really rose, which decides the name of a barrier triangle. */
export function triangleKind(v: number[], rising: boolean): TriangleKind | null {
  if (v.length !== 6 || !(v[1] > v[0])) return null;
  const w = sizes(v), h = Math.max(w[0], w[1]), level = (a: number, b: number) => Math.abs(a - b) <= 0.08 * h;
  if (v[4] >= v[5] || w[1] > 2 * w[0]) return null;
  if (level(v[1], v[3]) && v[4] > v[2] && !level(v[2], v[4]) && v[5] <= v[3]) return rising ? "ascending" : "descending";
  if (level(v[2], v[4]) && v[3] < v[1] && !level(v[1], v[3]) && v[5] < v[3]) return rising ? "descending" : "ascending";
  if (v[1] > v[3] && v[3] > v[5] && v[2] < v[4]) return v[2] < v[0] ? "running" : "contracting";
  if (v[3] > v[1] && v[4] < v[2] && v[5] > v[3] && w[2] > w[1] && w[3] > w[2]) return "expanding";
  return null;
}
export type DiagonalKind = "contracting" | "expanding";
/** Five waves in a wedge, the one five-wave form in which wave 4 enters wave 1. `t` holds the bar of each point; without it the points are evenly spaced.
 * Wave lengths are measured as shares of price, and the line through the ends of waves 1 and 3 must close on (or open from) the line through 2 and 4. */
export function diagonalKind(v: number[], t: number[] = v.map((_, k) => k)): DiagonalKind | null {
  if (v.length !== 6 || !(v[2] > v[0] && v[3] > v[1] && v[4] > v[2] && v[4] <= v[1] && v[5] > v[3])) return null;
  const y = v.map(x => Math.sign(x) * Math.log(Math.abs(x))), w = sizes(y), slope = (a: number, b: number) => (y[b] - y[a]) / (t[b] - t[a]), odd = slope(1, 3), even = slope(2, 4);
  if (w[2] < w[0] && w[3] < w[1] && w[4] < w[2]) return odd < even ? "contracting" : null;
  return w[2] > w[0] && w[3] > w[1] && w[4] > w[2] && odd > even ? "expanding" : null;
}
/** Five waves whose fifth stops short of the third. It needs a dominant wave 3 and a real wave 5. */
export function truncated(v: number[]): boolean {
  if (v.length !== 6) return false;
  const w = sizes(v);
  return v[1] > v[0] && v[2] > v[0] && v[3] > v[1] && v[4] > v[1] && v[5] > v[4] && v[5] <= v[3] && w[2] > w[0] && w[4] >= 0.618 * w[3];
}
/** Three corrections joined by two X waves: each push goes further, but the overlap rules out a five. */
export function tripleThree(v: number[], t?: number[]): boolean {
  return v.length === 6 && v[1] > v[0] && v[2] > v[0] && v[3] > v[1] && v[4] > v[2] && v[5] > v[3] && v[4] <= v[1] && !diagonalKind(v, t);
}
/** Which of waves 1, 3 and 5 is extended: at least 1.618 times the next longest. */
export function extended(v: number[]): 1 | 3 | 5 | null {
  const w = sizes(v), odd = ([[1, w[0]], [3, w[2]], [5, w[4]]] as [1 | 3 | 5, number][]).sort((a, b) => b[1] - a[1]);
  return odd[0][1] >= 1.618 * odd[1][1] ? odd[0][0] : null;
}
