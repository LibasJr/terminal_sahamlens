import type { Groups } from "./research.ts";
import type { Candle } from "./engine.ts";
import { day, riskLevels } from "./rating.ts";
import { metrics } from "./walk.ts";

const buy = 1.0015 * 1.001,
  sell = 0.9975 * 0.999;
export const floorTick = (p: number) => {
  const tick =
    p >= 5000 ? 25 : p >= 2000 ? 10 : p >= 500 ? 5 : p >= 200 ? 2 : 1;
  return Math.floor(p / tick) * tick;
};
export function raisedAtrStop(stop: number, close: number, atr: number, width: number) {
  return Math.max(stop, floorTick(close - width * atr));
}
export function initialAtrStop(entry: number, atr: number) {
  return Math.max(1, floorTick(entry - atr));
}
export function stopFill(bar: Candle, stop: number) {
  return bar.low <= stop ? Math.min(stop, bar.open) : null;
}
export function sizeOrder(
  capital: number,
  risk: number,
  limit: number,
  stop: number,
) {
  if (!(capital > 0 && risk > 0 && limit > stop && stop > 0)) return 0;
  return Math.floor(
    Math.min(
      (capital * 0.2) / (limit * buy),
      (capital * risk) / 100 / (limit * buy - stop * sell),
    ) / 100,
  );
}
type Bar = Candle & { atr: number };
export function execute(
  prev: Bar,
  path: Bar[],
  dip: number,
  width: number,
  capital: number,
  risk: number,
) {
  const limit = floorTick(prev.close - dip * prev.atr);
  let stop = floorTick(limit - width * prev.atr);
  const lots = sizeOrder(capital, risk, limit, stop);
  if (!lots) return null;
  if (path[0].low >= limit) return { lots, marks: [], reason: "Luput", limit };
  const entry = Math.min(limit, path[0].open);
  stop = Math.max(1, floorTick(entry - width * prev.atr));
  const marks: number[] = [];
  let reason = "H+5";
  for (let i = 0; i < 5; i++) {
    const b = path[i];
    const hit = b.low <= stop;
    const price = hit ? Math.min(stop, b.open) : b.close;
    marks.push((price * sell - entry * buy) * 100 * lots);
    if (hit) {
      reason = i && b.open < stop ? "Gap" : "Stop";
      break;
    }
    stop = raisedAtrStop(stop, b.close, b.atr, width);
  }
  return { lots, marks, reason, limit };
}
type G = Groups[number];
type Series = Map<string, Map<string, Bar>>;
function batch(
  g: G,
  series: Series,
  dates: string[],
  capital: number,
  risk: number,
  dip: number,
  width: number,
) {
  const marks = [0, 0, 0, 0, 0];
  let orders = 0,
    fills = 0,
    wins = 0,
    stops = 0,
    gaps = 0;
  if (!g.missing)
    for (const t of g.trades) {
      const bars = series.get(t.code)!;
      const r = execute(
        bars.get(g.date)!,
        dates.map((d) => bars.get(d)!),
        dip,
        width,
        capital,
        risk,
      );
      if (!r) continue;
      orders++;
      if (!r.marks.length) continue;
      fills++;
      if (r.reason !== "H+5") stops++;
      if (r.reason === "Gap") gaps++;
      if (r.marks.at(-1)! > 0) wins++;
      for (let i = 0; i < 5; i++) marks[i] += r.marks[i] ?? r.marks.at(-1)!;
    }
  return {
    orders,
    fills,
    wins,
    stops,
    gaps,
    missing: Number(g.missing),
    marks: marks.map((x) => (100 * x) / capital),
  };
}
type Batch = ReturnType<typeof batch>;
function stats(b: Batch[]) {
  let equity = 100,
    peak = 100,
    dd = 0;
  const values = b.map((x) => {
    for (const mark of x.marks) {
      const current = equity * (1 + mark / 100);
      peak = Math.max(peak, current);
      dd = Math.min(dd, 100 * (current / peak - 1));
    }
    equity *= 1 + x.marks[4] / 100;
    return x.fills ? x.marks[4] : null;
  });
  const sum = (k: Exclude<keyof Batch, "marks">) =>
    b.reduce((n, x) => n + x[k], 0);
  return {
    ...metrics(values),
    dd,
    orders: sum("orders"),
    fills: sum("fills"),
    wins: sum("wins"),
    stops: sum("stops"),
    gaps: sum("gaps"),
    missing: sum("missing"),
  };
}
export function limitLab(
  groups: Groups,
  index: Candle[],
  inputs: { code: string; daily: Candle[] }[],
  capital = 10000000,
  risk = 0.5,
) {
  const dates = index.map((b) => day(b.time));
  const needed = new Set(groups.flatMap((g) => g.trades.map((t) => t.code)));
  const series: Series = new Map();
  for (const x of inputs)
    if (needed.has(x.code))
      series.set(
        x.code,
        new Map(
          x.daily.map((b, i) => [
            day(b.time),
            {
              ...b,
              atr:
                riskLevels(x.daily.slice(Math.max(0, i - 14), i + 1))?.atr ?? 0,
            },
          ]),
        ),
      );
  const calendar = [...new Set(groups.map((g) => g.date))];
  const models = [...new Set(groups.map((g) => g.rule))].flatMap((rule) => {
    const rows = groups.filter((g) => g.rule === rule);
    return [0.25, 0.5, 1].flatMap((dip) =>
      [1, 1.5, 2].map((width) => {
        let balance = capital;
        const run = (i: number, c: number) => {
          const start = dates.indexOf(rows[i].date) + 1;
          return batch(
            rows[i],
            series,
            dates.slice(start, start + 5),
            c,
            risk,
            dip,
            width,
          );
        };
        const history = rows.map((_, i) => {
          if (i === 24) balance = capital;
          const b = run(i, balance);
          balance += (balance * b.marks[4]) / 100;
          return b;
        });
        const test = history.slice(24);
        const top = Math.max(...test.map((b) => b.marks[4]));
        return {
          rule,
          dip,
          width,
          run,
          history,
          summary: {
            rule,
            dip,
            width,
            ...stats(test),
            year: stats(
              test.filter((_, j) => calendar[j + 24].startsWith("2026")),
            ).total,
            withoutBest: stats(
              test.filter(
                (_, j) => j !== test.findIndex((b) => b.marks[4] === top),
              ),
            ).total,
          },
        };
      }),
    );
  });
  const fixed = models
    .map((m) => m.summary)
    .sort((a, b) => (b.total ?? -Infinity) - (a.total ?? -Infinity));
  const ledger: Batch[] = [];
  const folds = [];
  let balance = capital;
  for (let i = 24; i < calendar.length; i += 4) {
    const winner = models
      .flatMap((m) => {
        const s = stats(m.history.slice(i - 24, i));
        if (s.missing || s.count < 8 || s.total! <= 0 || s.dd < -15) return [];
        return [{ m, score: s.total! / (5 - s.dd) }];
      })
      .sort((a, b) => b.score - a.score)[0]?.m;
    const test: Batch[] = [];
    for (let j = i; j < Math.min(i + 4, calendar.length); j++) {
      if (!winner) continue;
      const b = winner.run(j, balance);
      balance += (balance * b.marks[4]) / 100;
      test.push(b);
      ledger.push(b);
    }
    folds.push({
      date: calendar[i],
      rule: winner?.rule ?? "Kas",
      dip: winner?.dip ?? null,
      width: winner?.width ?? null,
      ...stats(test),
    });
  }
  return {
    capital,
    risk,
    fixed,
    folds,
    walk: stats(ledger),
    start: calendar[24],
    end: groups.at(-1)?.end,
  };
}
