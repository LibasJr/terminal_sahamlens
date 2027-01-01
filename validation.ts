import { metrics } from "./walk.ts";
import { exits } from "./evaluation.ts";
import type { Groups } from "./research.ts";

const windowSize = 24,
  block = 4,
  minimum = 8;
type G = Groups[number];
function net(g: G, k: number) {
  if (g.trades.length !== 5 || g.missing) return null;
  const r = g.trades.map((t) => t.returns[k]);
  return r.some((x) => x == null)
    ? null
    : r.reduce<number>((a, b) => a + b!, 0) / 5;
}
export function validate(groups: Groups) {
  const calendar = new Map<string, Map<string, G>>();
  for (const g of groups) {
    if (!calendar.has(g.date)) calendar.set(g.date, new Map());
    calendar.get(g.date)!.set(g.rule, g);
  }
  const dates = [...calendar.keys()].sort();
  const rows = dates.map((d) => calendar.get(d)!);
  const models = [...(rows[0]?.keys() ?? [])].flatMap((rule) =>
    exits.map((exit, k) => ({ rule, k, label: rule + " · " + exit })),
  );
  const folds = [];
  const ledger: {
    date: string;
    end: string;
    regime: string;
    label: string;
    value: number | null;
    missing: boolean;
    codes: string;
  }[] = [];
  for (let i = windowSize; i < dates.length; i += block) {
    const past = rows.slice(i - windowSize, i);
    const ranks = models
      .flatMap((m) => {
        const training = past.map((r) => r.get(m.rule)!);
        if (training.some((g) => !g || g.end > dates[i] || g.missing))
          return [];
        const stats = metrics(training.map((g) => net(g, m.k)));
        if (stats.count < minimum || !(stats.total! > 0)) return [];
        return [
          {
            ...m,
            stats,
            score: stats.total! / (5 + Math.abs(stats.drawdown!)),
          },
        ];
      })
      .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
    const winner = ranks[0];
    const test = rows.slice(i, i + block).map((r, j) => {
      const g = winner ? r.get(winner.rule) : undefined;
      const value = g ? net(g, winner.k) : null;
      const first = r.values().next().value!;
      return {
        date: dates[i + j],
        end: first.end,
        regime: first.regime,
        label: winner?.label ?? "Kas",
        value,
        missing: !!winner && (!g || g.missing),
        codes: g?.trades.map((t) => t.code).join(" ") ?? "",
      };
    });
    ledger.push(...test);
    folds.push({
      start: dates[i],
      end: test.at(-1)!.end,
      from: dates[i - windowSize],
      label: winner?.label ?? "Kas",
      train: winner?.stats.total ?? null,
      n: winner?.stats.count ?? 0,
      size: test.length,
      missing: test.filter((t) => t.missing).length,
      ...metrics(test.map((t) => t.value)),
    });
  }
  const fixed = models
    .map((m) => {
      const series = rows.slice(windowSize).map((r) => r.get(m.rule)!);
      const values = series.map((g) => net(g, m.k));
      const best = values.indexOf(
        Math.max(...values.filter((v): v is number => v !== null)),
      );
      return {
        label: m.label,
        withoutBest: metrics(values.filter((_, i) => i !== best)).total,
        year: metrics(
          values.filter((_, i) => series[i].date.startsWith("2026")),
        ).total,
        missing: series.filter((g) => g.missing).length,
        ...metrics(values),
      };
    })
    .sort((a, b) => (b.total ?? -Infinity) - (a.total ?? -Infinity));
  const regimes = ["Bullish", "Sideways", "Bearish"].map((label) => ({
    label,
    ...metrics(ledger.filter((t) => t.regime === label).map((t) => t.value)),
  }));
  return {
    folds,
    ledger,
    fixed,
    regimes,
    missing: ledger.filter((t) => t.missing).length,
    ...metrics(ledger.map((t) => t.value)),
  };
}
