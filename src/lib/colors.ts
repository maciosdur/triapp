// Skala kolorów cen: zielony (tanio) → żółty → czerwony (drogo), liczona względem wszystkich cen w projekcie.
const STOPS: [number, [number, number, number]][] = [
  [0, [74, 222, 128]],
  [0.5, [251, 191, 36]],
  [1, [248, 113, 113]],
];

export function scaleColor(t: number): string {
  const x = Math.max(0, Math.min(1, t));
  for (let i = 1; i < STOPS.length; i++) {
    const [t1, c1] = STOPS[i];
    const [t0, c0] = STOPS[i - 1];
    if (x <= t1) {
      const k = (x - t0) / (t1 - t0);
      const c = c0.map((v, j) => Math.round(v + (c1[j] - v) * k));
      return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
    }
  }
  return 'rgb(248, 113, 113)';
}

export const UNKNOWN_COLOR = '#9aa1b0';

/** Zwraca funkcję cena → kolor na podstawie rangi ceny w zbiorze. */
export function priceScale(prices: number[]): (p: number | null) => string {
  const sorted = [...prices].filter(p => isFinite(p)).sort((a, b) => a - b);
  if (!sorted.length) return () => UNKNOWN_COLOR;
  return p => {
    if (p == null) return UNKNOWN_COLOR;
    if (sorted.length === 1) return scaleColor(0.15);
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < p) lo = m + 1; else hi = m; }
    return scaleColor(lo / (sorted.length - 1));
  };
}
