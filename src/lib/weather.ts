import { addDays, today } from './dates';

export interface Climate { tmax: number; tmin: number; rainDays: number; days: number; from: string; to: string }

/** Pogoda z tego samego okresu rok wcześniej (archiwum Open-Meteo) jako przybliżenie klimatu. */
export async function climate(lat: number, lon: number, from: string, to: string): Promise<Climate | null> {
  const shift = (iso: string) => {
    let y = Number(iso.slice(0, 4)) - 1;
    const t = today();
    while (`${y}${iso.slice(4)}` > addDays(t, -7)) y--;
    return `${y}${iso.slice(4)}`;
  };
  const a = shift(from), b = shift(to < from ? from : to);
  const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${a}&end_date=${b}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto`;
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const j = await r.json();
    const mx: number[] = j.daily?.temperature_2m_max ?? [], mn: number[] = j.daily?.temperature_2m_min ?? [], pr: number[] = j.daily?.precipitation_sum ?? [];
    if (!mx.length) return null;
    const avg = (xs: number[]) => xs.filter(x => x != null).reduce((s, x) => s + x, 0) / Math.max(1, xs.filter(x => x != null).length);
    return { tmax: avg(mx), tmin: avg(mn), rainDays: pr.filter(x => x >= 1).length, days: mx.length, from: a, to: b };
  } catch { return null; }
}
