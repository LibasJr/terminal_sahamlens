import { shortlist } from "./evaluation.ts";
import { floorTick, sizeOrder } from "./limit.ts";
import { riskLevels, day } from "./rating.ts";
import type { Candle } from "./engine.ts";

type Order = {
  code: string;
  limit: number;
  stop: number;
  lots: number;
  entry?: number;
  last?: number;
};
function account(name: string, dip: number, width: number) {
  return {
    name,
    dip,
    width,
    cash: 1e7,
    equity: 1e7,
    peak: 1e7,
    dd: 0,
    wins: 0,
    closed: 0,
    orders: [] as Order[],
    log: [] as {
      date: string;
      code: string;
      price: number;
      lots: number;
      event: string;
      pnl: number;
    }[],
  };
}
export function initial() {
  return {
    last: "",
    sessions: 0,
    regime: "",
    accounts: [1, 1.5, 2]
      .map((w) => account("Dasar + filter", 0.5, w))
      .concat(account("Koreksi volume rendah", 1, 2)),
  };
}
type Input = { code: string; daily: Candle[]; board?: string };
export function advance(
  state: ReturnType<typeof initial>,
  index: Candle[],
  inputs: Input[],
) {
  state = structuredClone(state);
  for (let i = 0; i < index.length; i++) {
    const date = day(index[i].time);
    if (!date.startsWith("2027") || date <= state.last) continue;
    const age = state.sessions % 5;
    const bars = new Map(
      inputs.map((x) => [x.code, x.daily.filter((b) => day(b.time) <= date)]),
    );
    const eventAge = age || 5;
    for (const a of state.accounts) {
      const keep: Order[] = [];
      for (const o of a.orders) {
        const history = bars.get(o.code),
          b = history?.at(-1);
        if (!b || day(b.time) !== date || !(b.volume > 0))
          throw Error("Candle belum lengkap " + o.code + " " + date);
        const n = o.lots * 100;
        function record(event: string, price: number, pnl = 0) {
          a.log.push({ date, code: o.code, lots: o.lots, event, price, pnl });
        }
        if (!o.entry) {
          if (b.low >= o.limit) {
            record("Luput", o.limit);
            continue;
          }
          o.entry = Math.min(o.limit, b.open);
          const atr = riskLevels(history!.slice(0, -1))!.atr;
          o.stop = Math.max(1, floorTick(o.entry - a.width * atr));
          a.cash -= o.entry * n * 1.0015 * 1.001;
          record("Beli", o.entry);
        }
        if (b.low <= o.stop || eventAge === 5) {
          const hit = b.low <= o.stop;
          const price = hit ? Math.min(b.open, o.stop) : b.close;
          const proceeds = n * price * 0.9975 * 0.999;
          const pnl = proceeds - n * o.entry * 1.0015 * 1.001;
          a.cash += proceeds;
          a.closed++;
          if (pnl > 0) a.wins++;
          record(hit ? "Stop" : "H+5", price, pnl);
        } else {
          o.last = b.close;
          o.stop = Math.max(
            o.stop,
            floorTick(b.close - a.width * riskLevels(history!)!.atr),
          );
          keep.push(o);
        }
      }
      a.orders = keep;
      a.equity =
        a.cash +
        keep.reduce((n, o) => n + o.last! * o.lots * 100 * 0.9975 * 0.999, 0);
      a.peak = Math.max(a.peak, a.equity);
      a.dd = Math.min(a.dd, 100 * (a.equity / a.peak - 1));
    }
    if (!age) {
      const rows = inputs.map((x) => ({
        ...x,
        daily: bars.get(x.code)!,
        annual: [],
      }));
      const ranking = shortlist(index.slice(0, i + 1), rows);
      state.regime = ranking.base.regime;
      for (const a of state.accounts) {
        const picks = a.dip === 1 ? ranking.quiet : ranking.lists[1].picks;
        if (picks.length !== 5) continue;
        for (const x of picks) {
          const limit = floorTick(x.price - a.dip * x.atr),
            stop = floorTick(limit - a.width * x.atr);
          const lots = sizeOrder(a.cash, 0.5, limit, stop);
          if (lots) a.orders.push({ code: x.code, limit, stop, lots });
        }
      }
    }
    state.last = date;
    state.sessions++;
  }
  return state;
}
