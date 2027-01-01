import { day, reference, technicalScore, type Input } from "./rating.ts";
import type { Candle } from "./engine.ts";

// Keep the selection fixed before checking any future fills.
export function evaluate(index: Candle[], inputs: Input[], cutoff: string) {
  const sessions = index.filter(b => day(b.time) <= cutoff);
  if (!sessions.length || day(sessions.at(-1)!.time) !== cutoff)
    throw Error("Tanggal akhir IHSG tidak ditemukan");
  const universe = [...new Map(inputs.map(x => [x.code, x])).values()].map(x => ({
    ...x, prices: new Map(x.daily.map(b => [day(b.time), b])),
  }));
  const stats = [5, 10].flatMap(size => [1, 3, 5].map(h => ({
    size, h, count: 0, skipped: 0, wins: 0, total: 0, benchmark: 0,
  })));
  for (let i = 20; i < sessions.length - 1; i++) {
    const base = reference(sessions.slice(0, i + 1), Date.parse(day(sessions[i].time)) / 1000 + 86399);
    const ordered = universe.flatMap(x => {
      try {
        const { tech, vs } = technicalScore(x, base);
        return [{ x, tech, vs }];
      } catch { return []; } // Ineligible at the decision date
    }).sort((a,b) => b.tech - a.tech || b.vs - a.vs || a.x.code.localeCompare(b.x.code));
    const entry = sessions[i+1];
    for (const s of stats) {
      const exit = sessions[i+s.h];
      if (!exit || ordered.length < s.size) continue;
      let sum = 0, wins = 0, fills = 0;
      for (const { x } of ordered.slice(0,s.size)) {
        const a = x.prices.get(day(entry.time)), b = x.prices.get(day(exit.time));
        if (!a || !b || !(a.volume > 0 && b.volume > 0 && a.open > 0 && b.close > 0)) continue;
        const net = 100 * (b.close * 0.9975 / (a.open * 1.0015) - 1);
        sum += net;
        wins += Number(net > 0);
        fills++;
      }
      if (fills !== s.size) { s.skipped++; continue; }
      s.total += sum / s.size;
      s.wins += wins;
      s.benchmark += 100 * (exit.close / entry.open - 1);
      s.count++;
    }
  }
  return stats;
}
