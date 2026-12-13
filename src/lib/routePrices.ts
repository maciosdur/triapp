import { useEffect, useMemo, useState } from 'react';
import { distanceKm, isSameCity } from './airports';
import { usePriceFn, useBoard, useData } from './store';
import { cheapestFrom, type TPTicket } from './travelpayouts';

export interface DestPrice { price: number; date: string; src: 'mine' | 'tp'; airline?: string; optionId?: string }

const tpCache = new Map<string, Promise<TPTicket[]>>();

/** Najniższe znane ceny z lotniska `origin` od dnia `from`: Twoje zapisane loty, a jeśli jest token – Travelpayouts. */
export function useRoutePrices(origin: string | null, from: string | null): Map<string, DestPrice> {
  const board = useBoard();
  const price = usePriceFn();
  const token = useData(s => s.settings.tpToken);
  const currency = useData(s => s.settings.currency);
  const transferKm = useData(s => s.settings.transferKm);
  const [tp, setTp] = useState<TPTicket[]>([]);
  const month = from?.slice(0, 7) ?? null;

  useEffect(() => {
    setTp([]);
    if (!origin || !month || !token) return;
    const key = `${origin}|${month}|${currency}`;
    let p = tpCache.get(key);
    if (!p) { p = cheapestFrom(origin, month, token, currency).catch(() => []); tpCache.set(key, p); }
    let alive = true;
    p.then(r => alive && setTp(r));
    return () => { alive = false; };
  }, [origin, month, token, currency]);

  return useMemo(() => {
    const m = new Map<string, DestPrice>();
    if (!origin) return m;
    for (const t of tp) {
      if (from && t.date < from) continue;
      const cur = m.get(t.destination);
      if (!cur || t.price < cur.price) m.set(t.destination, { price: t.price, date: t.date, src: 'tp', airline: t.airline });
    }
    // własne loty mają pierwszeństwo – to ceny, które sam sprawdziłeś
    for (const o of board.options) {
      if (!(o.from === origin || isSameCity(o.from, origin) || distanceKm(o.from, origin) <= transferKm)) continue;
      if (from && o.dateTo < from) continue;
      const p = price(o);
      if (p == null) continue;
      const cur = m.get(o.to);
      if (!cur || cur.src === 'tp' || p < cur.price) m.set(o.to, { price: p, date: from && o.dateFrom < from ? from : o.dateFrom, src: 'mine', airline: o.carrier, optionId: o.id });
    }
    return m;
  }, [origin, from, tp, board.options, price, transferKm]);
}
