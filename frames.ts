import type { Candle } from "./engine.ts";
export const frames = [
  [1, "1m"],
  [5, "5m"],
  [15, "15m"],
  [30, "30m"],
  [60, "1 jam"],
  [1440, "Harian"],
  [10080, "Mingguan"],
  [43200, "Bulanan"],
] as const;
export function bucket(t: number, step: number) {
  const d = new Date(t * 1000);
  if (step === 43200)
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000;
  if (step === 10080)
    return (Math.floor(t / 86400) - ((d.getUTCDay() + 6) % 7)) * 86400;
  return Math.floor(t / (step * 60)) * step * 60;
}
export function aggregate<T extends Candle>(data: T[], step: number) {
  const bars: T[] = [];
  for (const x of data) {
    const time = bucket(x.time, step),
      last = bars.at(-1);
    if (!last || last.time !== time) bars.push({ ...x, time });
    else {
      last.high = Math.max(last.high, x.high);
      last.low = Math.min(last.low, x.low);
      last.close = x.close;
      last.volume += x.volume;
    }
  }
  return bars;
}
export function validSeries(rows: unknown): rows is Candle[] {
  return (
    Array.isArray(rows) &&
    rows.length > 0 &&
    rows.every(
      (b, i) =>
        b &&
        [b.time, b.open, b.high, b.low, b.close, b.volume].every(
          Number.isFinite,
        ) &&
        Number.isInteger(b.time) &&
        b.time > 0 &&
        (!i || b.time > rows[i - 1].time) &&
        b.low > 0 &&
        b.low <= Math.min(b.open, b.close) &&
        b.high >= Math.max(b.open, b.close) &&
        b.volume >= 0,
    )
  );
}
export function cleanMarket(data: {
  stocks?: Record<string, Candle[]>;
  index?: Candle[];
  errors?: Record<string, string>;
  daily?: Record<string, { price: number; time: number }>;
}) {
  data.errors ??= {};
  data.stocks ??= {};
  for (const [k, v] of Object.entries(data.stocks)) {
    if (!validSeries(v)) {
      delete data.stocks[k];
      data.errors[k] = "Candle tidak valid";
    }
  }
  for (const [k, v] of Object.entries(data.daily ?? {})) {
    if (
      !v ||
      !Number.isFinite(v.price) ||
      v.price <= 0 ||
      !Number.isInteger(v.time) ||
      v.time <= 0
    ) {
      delete data.daily![k];
      data.errors[k] = "Referensi harian tidak valid";
    }
  }
  if (!validSeries(data.index)) data.index = [];
}
