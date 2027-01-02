import { day, riskLevels } from "./rating.ts";
import { phase, type Groups } from "./research.ts";
import { exitTrade, liquid } from "./walk.ts";
import type { Candle } from "./engine.ts";

const bands = [[0, 39], [40, 59], [60, 79], [80, 100]] as const;
const bin = () => ({ count: 0, skipped: 0, positive: 0, sum: 0 });
export type CalibrationBuckets = Record<string, ReturnType<typeof bin>[]>;
type Rated = { tech: number; bars: Candle[]; x: { prices: Map<string, Candle> } };

export function recordCalibration(
  table: CalibrationBuckets, date: string, ordered: Rated[], history: string[], future: Candle[],
) {
  const dates = future.map(b => day(b.time));
  if (dates.length !== 5 || phase(date) !== phase(dates[4])) return;
  const cells = table[phase(date)] ??= bands.map(bin);
  for (const { tech, bars, x } of ordered) {
    if (!liquid(bars, history)) continue;
    const atr = riskLevels(bars)?.atr;
    if (!(atr && atr > 0)) continue;
    const band = bands.findIndex(([from, to]) => from <= tech && tech <= to);
    const cell = cells[band];
    if (!cell) continue;
    const result = exitTrade(dates.map(d => x.prices.get(d)), atr, 0);
    if (!result) {
      cell.skipped++;
      continue;
    }
    cell.count++;
    cell.positive += Number(result.net > 0);
    cell.sum += result.net;
  }
}

export function calibrationSummary(table: CalibrationBuckets) {
  return Object.entries(table).flatMap(([phase, cells]) =>
    cells.map(({count, skipped, positive, sum}, i) => ({
      phase, range: bands[i].join("–"), count, skipped,
      win: count ? 100 * positive / count : null,
      net: count ? sum / count : null,
    })),
  );
}

export function signalSummary(groups: Groups) {
  const byRule = new Map<string, Groups>();
  for (const group of groups) {
    const key = group.phase + "|" + group.rule;
    if (!byRule.has(key)) byRule.set(key, []);
    byRule.get(key)!.push(group);
  }
  return [...byRule.values()].flatMap(list => [1, 3, 5].map((horizon, index) => {
    let skipped = 0, cash = 0, groups = 0, count = 0, sum = 0, positive = 0;
    for (const group of list) {
      if (!group.trades.length) { cash++; continue; }
      const fills = group.trades.map(t => t.returns[index]);
      if (fills.length !== 5 || fills.some(x => x == null)) { skipped++; continue; }
      groups++;
      for (const net of fills) {
        count++;
        sum += net!;
        positive += Number(net! > 0);
      }
    }
    return { phase: list[0].phase, rule: list[0].rule, horizon,
      groups, count, cash, skipped,
      win: count ? 100 * positive / count : null, net: count ? sum / count : null };
  }));
}
