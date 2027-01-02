import type { Candle } from "./engine.ts";
import { archiveInputs, type ArchiveSource } from "./archive.ts";
import { initialAtrStop, raisedAtrStop, stopFill } from "./limit.ts";
import { day, riskLevels } from "./rating.ts";
import { phase, type Groups } from "./research.ts";
import { simulate } from "./ranking.ts";
import { exitTrade, netTradeReturn, tradeCosts } from "./walk.ts";
import { entryFilter, type EntryAction } from "./entryFilter.ts";
import type { Journal } from "./SessionPlanner";

export const methods = [
  "Tutup H+1",
  "Tutup H+3",
  "Tutup H+5",
  "SL 1 ATR / TP 2 ATR",
  "SL 2 ATR / TP 4 ATR",
  "Trailing 1 ATR",
] as const;
type Exit = NonNullable<ReturnType<typeof exitTrade>> & { stop?: number };

export function compareExits(
  path: (Candle | undefined)[],
  atr: number,
  atrAtClose: number[],
  costs = tradeCosts,
): Exit[] | null {
  // Require the same full H+5 path even if an individual rule would exit sooner.
  if (
    path.length !== 5 ||
    !exitTrade(path, atr, 0, 5, costs) ||
    atrAtClose.length < 4 ||
    !atrAtClose.slice(0, 4).every((n) => n > 0 && Number.isFinite(n))
  )
    return null;
  const bars = path as Candle[];
  const entry = bars[0].open;
  let stop = initialAtrStop(entry, atr);
  let trailing: Exit | undefined;
  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];
    const price = stopFill(bar, stop);
    if (price !== null) {
      trailing = {
        reason: "stop",
        price,
        time: bar.time,
        net: netTradeReturn(entry, price, costs),
        stop,
      };
      break;
    }
    if (i < 4) stop = raisedAtrStop(stop, bar.close, atrAtClose[i], 1);
  }
  const fixed = [1, 3, 5].map((h) =>
    exitTrade(path.slice(0, h), atr, 0, h, costs)!,
  );
  return [
    ...fixed,
    exitTrade(path, atr, 1, 5, costs)!,
    exitTrade(path, atr, 2, 5, costs)!,
    trailing ?? { ...fixed[2], stop },
  ];
}

type Position = {
  code: string;
  date: string;
  entryDate: string;
  entry: number;
  atr: number;
  filter: ReturnType<typeof entryFilter>;
  low: number;
  marks: { time: number; net: number }[];
  costs: typeof tradeCosts;
  exits: Exit[];
};
type Group = {
  source: "archive" | "journal";
  phase: string;
  rule: string;
  cash: number;
  skipped: number;
  splits: number;
  unaudited: number;
  rows: Position[];
};
type Paths = Map<string, { bars: Candle[]; dates: Map<string, number> }>;

function track(
  group: Group,
  positions: Paths,
  source: ArchiveSource,
  code: string,
  date: string,
  dates: string[],
  atr: number,
  costs = tradeCosts,
  frozen?: Journal["plans"][number],
) {
  const series = positions.get(code);
  const eventList = source.actions?.[code];
  const actions =
    source.entryActions?.[code] ??
    eventList?.map(([time, kind]) => ({
      date: time,
      kind: kind as EntryAction["kind"],
    }));
  if (
    actions?.some(
      (event) =>
        event.kind === "splits" &&
        day(event.date) >= dates[0] &&
        day(event.date) <= dates[4],
    )
  ) {
    group.splits++;
    return;
  }
  const path = dates.map((t) => series?.bars[series.dates.get(t) ?? -1]);
  const trail = dates.slice(0, 4).map((t) => {
    const i = series?.dates.get(t);
    return series && i !== undefined
      ? (riskLevels(series.bars.slice(Math.max(0, i - 14), i + 1))?.atr ?? NaN)
      : NaN;
  });
  const results = compareExits(path, atr, trail, costs);
  const signalIndex = series?.dates.get(date);
  if (!results || !path[0] || !series || signalIndex === undefined) {
    group.skipped++;
    return;
  }
  if (frozen) {
    const ref = series?.bars[series.dates.get(date) ?? -1];
    const pick = frozen.plan.picks.find((p) => p.code === code);
    const sameCloses = [1, 3, 5].every((h, i) => {
      const stored = frozen.outcomes[code]?.[h];
      return (
        stored?.state === "done" &&
        stored.entry_day === dates[0] &&
        stored.exit_day === dates[h - 1] &&
        stored.entry === path[0]?.open &&
        stored.exit === path[h - 1]?.close &&
        stored.net != null &&
        Math.abs(stored.net - results[i].net) < 1e-8
      );
    });
    if (
      !ref ||
      !pick ||
      Math.abs(ref.close / pick.price - 1) > 1e-5 ||
      !sameCloses
    ) {
      group.skipped++;
      return;
    }
  }
  if (!eventList) group.unaudited++;
  const signal = series.bars[signalIndex];
  group.rows.push({
    code,
    date,
    entryDate: dates[0],
    entry: path[0].open,
    atr,
    filter: entryFilter(
      signal.time,
      path[0].time,
      signal.close,
      atr,
      series.bars[Math.max(0, signalIndex - 13)].time,
      actions,
    ),
    low: Math.min(...path.map((bar) => bar!.low)),
    marks: path.map((bar) => ({
      time: bar!.time,
      net: netTradeReturn(path[0]!.open, bar!.close, costs),
    })),
    costs,
    exits: results,
  });
}

function archiveEquity(baskets: Position[][], method: number) {
  let equity = 1,
    peak = 1,
    drawdown = 0;
  for (const basket of baskets) {
    const startingEquity = equity;
    for (let i = 0; i < 5; i++) {
      const movement = basket.reduce((total, row) => {
        const mark = row.marks[i];
        const exit = row.exits[method];
        return total + (mark.time >= exit.time ? exit.net : mark.net);
      }, 0);
      // Five original selection slots. A position omitted from the matched sample stays in cash.
      equity = startingEquity * (1 + movement / 500);
      peak = Math.max(peak, equity);
      drawdown = Math.min(drawdown, 100 * (equity / peak - 1));
    }
  }
  return { drawdown, net: 100 * (equity - 1) };
}

function compareFilters(baskets: Position[][], rows: Position[]) {
  const trail = methods.length - 1;
  const modes = [
    { name: "Tanpa filter risiko", pass: () => true },
    { name: "Aksi korporasi saja", pass: (p: Position) => !p.filter.action },
    { name: "Batas ATR saja", pass: (p: Position) => !p.filter.highAtr },
    {
      name: "Aksi korporasi + batas ATR",
      pass: (p: Position) => !p.filter.action && !p.filter.highAtr,
    },
  ];
  const variants = modes.map(({ name, pass }) => {
    const taken = rows.filter(pass);
    return {
      name,
      taken: taken.length,
      skipped: rows.length - taken.length,
      mean: taken.length
        ? taken.reduce((sum, p) => sum + p.exits[trail].net, 0) / taken.length
        : null,
      ...archiveEquity(
        baskets.map((basket) => basket.filter(pass)),
        trail,
      ),
    };
  });
  const excluded = rows
    .filter((p) => !modes[3].pass(p))
    .sort((a, b) => a.exits[trail].net - b.exits[trail].net)
    .slice(0, 25)
    .map((p) => ({
      code: p.code,
      date: p.date,
      net: p.exits[trail].net,
      ...p.filter,
    }));
  return { variants, excluded };
}

function summarize(g: Group) {
  const { rows, ...counts } = g;
  const count = rows.length;
  const byDate = new Map<string, Position[]>();
  for (const row of rows) {
    const basket = byDate.get(row.date);
    if (basket) basket.push(row);
    else byDate.set(row.date, [row]);
  }
  const baskets = [...byDate.values()];
  const metrics = methods.map((method, n) => {
    const exits = rows.map((row) => row.exits[n]);
    const values = exits.map((exit) => exit.net);
    const sum = values.reduce((a, b) => a + b, 0);
    return {
      method,
      count,
      mean: count ? sum / count : null,
      win: count ? (100 * values.filter((x) => x > 0).length) / count : null,
      worst: count ? Math.min(...values) : null,
      drawdown:
        count && g.source === "archive"
          ? archiveEquity(baskets, n).drawdown
          : null,
      versusH5: count
        ? rows.reduce(
            (total, row) => total + row.exits[n].net - row.exits[2].net,
            0,
          ) / count
        : null,
      stop: exits.filter((exit) => exit.reason === "stop").length,
      target: exits.filter((exit) => exit.reason === "target").length,
      time: exits.filter((exit) => exit.reason === "time").length,
    };
  });
  const details = [...rows]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 25);
  const worst = metrics.map(
    ({ worst }, i) => rows.find((row) => row.exits[i].net === worst) ?? null,
  );
  const filters =
    count && g.source === "archive" ? compareFilters(baskets, rows) : null;
  return { ...counts, count, metrics, details, worst, filters };
}

export function exitValidation(source: ArchiveSource, journal: Journal) {
  const { ihsg, inputs, dates } = archiveInputs(source);
  const history: Groups = [];
  const last = day(ihsg.at(-1)!.time);
  simulate(ihsg, inputs, last, {
    groups: history,
    actions: source.actions ?? {},
    onlyDiagnostics: true,
  });
  const paths: Paths = new Map(
    inputs.map((row) => [
      row.code,
      {
        bars: row.daily,
        dates: new Map(row.daily.map((bar, i) => [day(bar.time), i])),
      },
    ]),
  );
  const groups = new Map<string, Group>();
  function bucket(source: Group["source"], phase: string, rule: string) {
    const key = JSON.stringify([source, phase, rule]);
    if (!groups.has(key))
      groups.set(key, {
        source,
        phase,
        rule,
        cash: 0,
        skipped: 0,
        splits: 0,
        unaudited: 0,
        rows: [],
      });
    return groups.get(key)!;
  }
  for (const group of history) {
    const sampled = bucket("archive", group.phase, group.rule);
    if (!group.trades.length) {
      sampled.cash++;
      continue;
    }
    const i = dates.get(group.date)!;
    const span = ihsg.slice(i + 1, i + 6).map((bar) => day(bar.time));
    for (const trade of group.trades) {
      track(sampled, paths, source, trade.code, group.date, span, trade.atr);
    }
  }
  for (const record of journal.plans) {
    const sampled = bucket("journal", phase(record.date), record.plan.rule);
    if (!record.plan.picks.length) {
      sampled.cash++;
      continue;
    }
    const i = dates.get(record.date);
    if (i === undefined || i + 5 >= ihsg.length) {
      sampled.skipped += record.plan.picks.length;
      continue;
    }
    const span = ihsg.slice(i + 1, i + 6).map((bar) => day(bar.time));
    for (const pick of record.plan.picks) {
      track(
        sampled,
        paths,
        source,
        pick.code,
        record.date,
        span,
        pick.atr,
        record.plan.costs,
        record,
      );
    }
  }
  return {
    first: day(ihsg[0].time),
    last,
    stocks: inputs.length,
    samples: [...groups.values()].map(summarize),
  };
}
