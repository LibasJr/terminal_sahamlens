import { historicalScore, type Version } from "./fundamentalHistory.ts";
import { day, riskLevels } from "./rating.ts";
import { phase, type Groups } from "./research.ts";
import { exitTrade, liquid } from "./walk.ts";
import type { Candle } from "./engine.ts";

const labels = ["0–<40", "40–<60", "60–<80", "80–100"];
const bucketIndex = (score: number) => score < 40 ? 0 : score < 60 ? 1 : score < 80 ? 2 : 3;
const bin = () => ({ count: 0, skipped: 0, positive: 0, sum: 0 });
export type CalibrationBuckets = Record<string, ReturnType<typeof bin>[]>;
type Rated = { tech: number; bars: Candle[]; x: { code?: string; prices: Map<string, Candle> } };
export type CombinedCalibration = {
  versions: Map<string,Version[]>;
  combined: CalibrationBuckets;
  matched: CalibrationBuckets;
  coverage: Record<string,{ eligible: number; covered: number; symbols: Set<string> }>;
};

function record(cell: ReturnType<typeof bin>, net: number | null) {
  if (net === null) { cell.skipped++; return; }
  cell.count++;
  cell.positive += Number(net > 0);
  cell.sum += net;
}

export function recordCalibration(
  table: CalibrationBuckets, date: string, ordered: Rated[], history: string[], future: Candle[], combined?: CombinedCalibration,
) {
  const dates = future.map(b => day(b.time));
  if (dates.length !== 5 || phase(date) !== phase(dates[4])) return;
  const period = phase(date);
  const cells = table[period] ??= labels.map(bin);
  const combo = combined ? (combined.combined[period] ??= labels.map(bin)) : null;
  const paired = combined ? (combined.matched[period] ??= labels.map(bin)) : null;
  const coverage = combined
    ? (combined.coverage[period] ??= { eligible: 0, covered: 0, symbols: new Set() })
    : null;
  for (const { tech, bars, x } of ordered) {
    if (!liquid(bars, history)) continue;
    const atr = riskLevels(bars)?.atr;
    if (!(atr && atr > 0)) continue;
    const net = exitTrade(dates.map(d => x.prices.get(d)), atr, 0)?.net ?? null;
    const bucket = bucketIndex(tech);
    record(cells[bucket], net);
    if (combo && paired && coverage && combined) {
      coverage.eligible++;
      const versions = combined.versions.get(x.code ?? "");
      const score = versions ? historicalScore(tech, versions, date) : null;
      if (score === null) continue;
      coverage.covered++;
      coverage.symbols.add(x.code!);
      record(combo[bucketIndex(score)], net);
      record(paired[bucket], net);
    }
  }
}

export function calibrationSummary(table: CalibrationBuckets) {
  return Object.entries(table).flatMap(([phase, cells]) =>
    cells.map(({count, skipped, positive, sum}, i) => ({
      phase, range: labels[i], count, skipped,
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
