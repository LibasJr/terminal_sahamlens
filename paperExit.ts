import type { Candle } from "./engine.ts";
import { entryFilter, type EntryAction } from "./entryFilter.ts";
import { initialAtrStop, raisedAtrStop, stopFill } from "./limit.ts";
import { riskLevels } from "./rating.ts";
import {
  buyCost,
  netSale,
  netTradeReturn,
  tradeCosts,
  validTradeBar,
} from "./walk.ts";

export const CAPITAL = 100_000_000;
const START_2027 = Date.UTC(2027, 0, 1) / 1000;
const END_2027 = Date.UTC(2028, 0, 1) / 1000;
type Costs = typeof tradeCosts;
type Plan = {
  published: number;
  costs: Costs;
  picks: { code: string; atr: number; price: number }[];
};
type Exit = {
  date: number;
  price: number;
  reason: "stop" | "h5";
  stop?: number;
  net: number;
};
type Position = {
  code: string;
  lots: number;
  entry: number;
  initialStop: number;
  stop: number;
  lastClose: number;
  passedFilter?: boolean;
  passedCorporate?: boolean;
  trailing?: Exit;
};
type Basket = {
  signal: number;
  entryDate: number;
  age: number;
  costs: Costs;
  positions: Position[];
};
type Closed = Position & {
  signal: number;
  entryDate: number;
  costs: Costs;
  trailing: Exit;
  h5: Exit;
};
type Account = {
  cash: number;
  equity: number;
  peak: number;
  drawdown: number;
  exits: number;
};
type FilterAccount = {
  since: number;
  initial: number;
  baselinePeak: number;
  baselineDrawdown: number;
  baselineExitOffset: number;
  offered: number;
  account: Account;
  rejected: ({ code: string; signal: number } & ReturnType<
    typeof entryFilter
  >)[];
};
type CorporateComparison = {
  since: number;
  offered: number;
  corporateRejected: number;
  combinedRejected: number;
  baseline: EquityPeriod;
  combined: EquityPeriod;
  account: Account;
};
type EquityPeriod = { initial: number; peak: number; drawdown: number };
export type PaperExitState = {
  last: number;
  started: number;
  skipped: number;
  cashSessions: number;
  pending: Basket | null;
  trailing: Account;
  fixed: Account;
  curve: {
    date: number;
    trailing: number;
    fixed: number;
    filtered?: number;
    corporate?: number;
  }[];
  closed: Closed[];
  trailingFilter?: FilterAccount;
  corporateComparison?: CorporateComparison;
};

function period(initial: number): EquityPeriod {
  return { initial, peak: initial, drawdown: 0 };
}

function mark(period: { peak: number; drawdown: number }, equity: number) {
  period.peak = Math.max(period.peak, equity);
  period.drawdown = Math.min(period.drawdown, 100 * (equity / period.peak - 1));
}

function account(initial = CAPITAL): Account {
  return {
    cash: initial,
    equity: initial,
    peak: initial,
    drawdown: 0,
    exits: 0,
  };
}

function initial(): PaperExitState {
  return {
    last: 0,
    started: 0,
    skipped: 0,
    cashSessions: 0,
    pending: null,
    trailing: account(),
    fixed: account(),
    curve: [],
    closed: [],
  };
}

type Input = {
  state: PaperExitState | null;
  calendar: number[];
  plans: Record<number, Plan>;
  series: Record<string, Candle[]>;
  splits: Record<string, number[]>;
  actions?: Record<string, EntryAction[]>;
};

export function advancePaperExit(input: Input) {
  const state = input.state ? structuredClone(input.state) : initial();
  const bars = new Map(
    Object.entries(input.series).map(([code, rows]) => [
      code,
      new Map(rows.map((bar, i) => [bar.time, { bar, i }])),
    ]),
  );
  let blocked: { date: number; code: string; reason: string } | null = null;

  for (const [i, date] of input.calendar.entries()) {
    if (date < START_2027 || date <= state.last) continue;
    if (date >= END_2027 && !state.pending) break;
    const signal = input.calendar[i - 1];
    const plan = input.plans[signal];
    // Publication is Unix UTC; the calendar uses WIB midnight as its date key.
    const onTime = plan && plan.published + 7 * 3600 < date + 9 * 3600;
    const entry = !state.pending && date < END_2027 && onTime ? plan : null;
    const selected = state.pending?.positions ?? entry?.picks ?? [];
    const stale = state.pending?.positions.find(
      (p) =>
        bars.get(p.code)?.get(state.last)?.bar.close !== p.lastClose ||
        bars.get(p.code)?.get(state.pending!.entryDate)?.bar.open !== p.entry ||
        input.splits[p.code]?.includes(date),
    );
    const missing = selected.find((p) => !bars.get(p.code)?.has(date));
    const invalid = state.pending?.positions.find(
      (p) => !validTradeBar(bars.get(p.code)?.get(date)?.bar),
    );
    if (stale || missing || invalid) {
      blocked = {
        date,
        code: (stale ?? missing ?? invalid)!.code,
        reason: stale
          ? "Harga acuan berubah atau ada stock split"
          : "Candle harian belum lengkap",
      };
      break;
    }

    if (!state.trailingFilter && !state.pending) {
      const initial = state.trailing.cash;
      state.trailingFilter = {
        since: date,
        initial,
        baselinePeak: initial,
        baselineDrawdown: 0,
        baselineExitOffset: state.trailing.exits,
        offered: 0,
        account: account(initial),
        rejected: [],
      };
    }
    const filtered = state.trailingFilter;
    if (!state.corporateComparison && !state.pending && filtered) {
      state.corporateComparison = {
        since: date,
        offered: 0,
        corporateRejected: 0,
        combinedRejected: 0,
        baseline: period(state.trailing.cash),
        combined: period(filtered.account.cash),
        account: account(state.trailing.cash),
      };
    }
    const corporate = state.corporateComparison;
    if (entry?.picks.length && filtered && corporate) {
      const budget =
        Math.min(
          state.trailing.cash,
          state.fixed.cash,
          filtered.account.cash,
          corporate.account.cash,
        ) / entry.picks.length;
      const positions: Position[] = [];
      for (const pick of entry.picks) {
        const source = bars.get(pick.code)!;
        const bar = source.get(date)!.bar;
        const ref = source.get(signal)?.bar.close;
        if (
          !validTradeBar(bar) ||
          !ref ||
          Math.abs(ref / pick.price - 1) > 1e-5 ||
          !(pick.atr > 0 && Number.isFinite(pick.atr)) ||
          input.splits[pick.code]?.includes(date)
        ) {
          state.skipped++;
          continue;
        }
        const lots = Math.floor(budget / buyCost(bar.open * 100, entry.costs));
        if (!lots) {
          state.skipped++;
          continue;
        }
        const stop = initialAtrStop(bar.open, pick.atr);
        const signalIndex = source.get(signal)!.i;
        const filter = entryFilter(
          signal,
          date,
          pick.price,
          pick.atr,
          input.series[pick.code][Math.max(0, signalIndex - 13)].time,
          input.actions?.[pick.code],
        );
        const passedCorporate = !filter.action;
        const passedFilter = !filter.highAtr && passedCorporate;
        filtered.offered++;
        corporate.offered++;
        if (!passedCorporate) corporate.corporateRejected++;
        if (!passedFilter) corporate.combinedRejected++;
        if (!passedFilter)
          filtered.rejected.push({ code: pick.code, signal, ...filter });
        positions.push({
          code: pick.code,
          lots,
          entry: bar.open,
          initialStop: stop,
          stop,
          lastClose: bar.close,
          passedFilter,
          passedCorporate,
        });
      }
      if (positions.length) {
        const spent = positions.reduce(
          (total, p) => total + buyCost(p.entry * p.lots * 100, entry.costs),
          0,
        );
        state.trailing.cash -= spent;
        state.fixed.cash -= spent;
        filtered.account.cash -= positions.reduce(
          (total, p) =>
            total +
            (p.passedFilter ? buyCost(p.entry * p.lots * 100, entry.costs) : 0),
          0,
        );
        corporate.account.cash -= positions.reduce(
          (total, p) =>
            total +
            (p.passedCorporate
              ? buyCost(p.entry * p.lots * 100, entry.costs)
              : 0),
          0,
        );
        state.started += positions.length;
        state.pending = {
          signal,
          entryDate: date,
          age: 0,
          costs: entry.costs,
          positions,
        };
      }
    }

    let trailValue = 0;
    let fixedValue = 0;
    let filteredValue = 0;
    let corporateValue = 0;
    const basket = state.pending;
    if (basket) {
      basket.age++;
      for (const p of basket.positions) {
        const { bar, i } = bars.get(p.code)!.get(date)!;
        const shares = p.lots * 100;
        const closeValue = netSale(bar.close * shares, basket.costs);
        p.lastClose = bar.close;
        const finalDay = basket.age === 5;
        if (!p.trailing) {
          const fill = stopFill(bar, p.stop);
          if (fill !== null || finalDay) {
            const price = fill ?? bar.close;
            p.trailing = {
              date,
              price,
              reason: fill === null ? "h5" : "stop",
              stop: p.stop,
              net: netTradeReturn(p.entry, price, basket.costs),
            };
            state.trailing.cash += netSale(price * shares, basket.costs);
            state.trailing.exits++;
            if (p.passedFilter && filtered) {
              filtered.account.cash += netSale(price * shares, basket.costs);
              filtered.account.exits++;
            }
            if (p.passedCorporate && corporate) {
              corporate.account.cash += netSale(price * shares, basket.costs);
              corporate.account.exits++;
            }
          } else {
            trailValue += closeValue;
            if (p.passedFilter) filteredValue += closeValue;
            if (p.passedCorporate) corporateValue += closeValue;
            const atr = riskLevels(
              input.series[p.code].slice(Math.max(0, i - 14), i + 1),
            )?.atr;
            if (atr && Number.isFinite(atr))
              p.stop = raisedAtrStop(p.stop, bar.close, atr, 1);
          }
        }
        if (finalDay) {
          state.fixed.cash += closeValue;
          state.fixed.exits++;
          const h5: Exit = {
            date,
            price: bar.close,
            reason: "h5",
            net: netTradeReturn(p.entry, bar.close, basket.costs),
          };
          state.closed.push({
            ...p,
            signal: basket.signal,
            entryDate: basket.entryDate,
            costs: basket.costs,
            trailing: p.trailing!,
            h5,
          });
        } else fixedValue += closeValue;
      }
      if (basket.age === 5) state.pending = null;
    } else {
      state.cashSessions++;
    }
    for (const [account, value] of [
      [state.trailing, trailValue],
      [state.fixed, fixedValue],
      ...(filtered ? [[filtered.account, filteredValue] as const] : []),
      ...(corporate ? [[corporate.account, corporateValue] as const] : []),
    ] as const) {
      account.equity = account.cash + value;
      mark(account, account.equity);
    }
    if (corporate && filtered) {
      mark(corporate.baseline, state.trailing.equity);
      mark(corporate.combined, filtered.account.equity);
    }
    if (filtered) {
      filtered.baselinePeak = Math.max(
        filtered.baselinePeak,
        state.trailing.equity,
      );
      filtered.baselineDrawdown = Math.min(
        filtered.baselineDrawdown,
        100 * (state.trailing.equity / filtered.baselinePeak - 1),
      );
    }
    state.curve.push({
      date,
      trailing: state.trailing.equity,
      fixed: state.fixed.equity,
      filtered: filtered?.account.equity,
      corporate: corporate?.account.equity,
    });
    state.last = date;
  }

  return { state, blocked };
}
