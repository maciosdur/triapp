export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r;
  const dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Zakrzywiona linia między punktami; łuk zawsze wygina się w lewo względem kierunku lotu,
 *  dzięki czemu loty A→B i B→A nie nakładają się na siebie. */
export function arc(
  a: [number, number],
  b: [number, number],
  curvature = 0.22,
  steps = 48,
): [number, number][] {
  let [x1, y1] = a;
  let [x2, y2] = b;
  if (Math.abs(x2 - x1) > 180) x2 += x2 < x1 ? 360 : -360;
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const dx = x2 - x1, dy = y2 - y1;
  const cx = mx - dy * curvature, cy = my + dx * curvature;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push([u * u * x1 + 2 * u * t * cx + t * t * x2, u * u * y1 + 2 * u * t * cy + t * t * y2]);
  }
  return pts;
}

export function arcPoint(a: [number, number], b: [number, number], curvature = 0.22, t = 0.5): [number, number] {
  const p = arc(a, b, curvature, 100);
  return p[Math.round(t * 100)];
}

export function circlePolygon(lat: number, lon: number, km: number, steps = 72): [number, number][] {
  const pts: [number, number][] = [];
  const dLat = km / 111.32;
  const dLon = km / (111.32 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 2 * Math.PI;
    pts.push([lon + dLon * Math.cos(t), lat + dLat * Math.sin(t)]);
  }
  return pts;
}

/** Bardzo zgrubny czas dojazdu lądem (autobus/pociąg) w godzinach. */
export function groundHours(km: number): number {
  return Math.max(0.5, (km * 1.25) / 70);
}

export function fmtHours(h: number): string {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60 / 5) * 5;
  if (hh === 0) return `${mm} min`;
  return mm ? `${hh} h ${mm} min` : `${hh} h`;
}

/** Linia przez kilka punktów (lot z przesiadkami): łagodne łuki między kolejnymi lotniskami, `steps + 1` punktów. */
export function pathArc(points: [number, number][], curvature = 0.22, steps = 48): [number, number][] {
  if (points.length <= 2) return arc(points[0], points[points.length - 1], curvature, steps);
  const per = Math.max(8, Math.ceil(steps / (points.length - 1)));
  const all: [number, number][] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const piece = arc(points[i], points[i + 1], curvature * 0.5, per);
    all.push(...(i ? piece.slice(1) : piece));
  }
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) out.push(all[Math.round((i / steps) * (all.length - 1))]);
  return out;
}
