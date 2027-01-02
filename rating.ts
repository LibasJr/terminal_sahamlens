import { trend, type Candle } from "./engine.ts";

export type Annual = {
  end: string;
  currency: string;
  OrdinarySharesNumber?: number;
  NetIncome?: number;
  StockholdersEquity?: number;
};
export type Input = {
  code: string;
  daily: Candle[];
  annual: Annual[];
  events?: { date: string; kind: string }[];
  board?: string;
};
export const day = (time: number) =>
  new Date(time * 1000).toISOString().slice(0, 10);
export const pct = (n: number) =>
  (n > 0 ? "+" : "") +
  n.toLocaleString("id-ID", { maximumFractionDigits: 2 }) +
  "%";
const fmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format;
const ret = (current: number, base: number) => 100 * (current / base - 1);
export function riskLevels(bars: Candle[]) {
  const window = bars.slice(-15);
  if (window.length < 15) return null;
  const atr = window.slice(1).reduce((sum, b, i) => {
    const prev = window[i].close;
    return sum + Math.max(b.high, prev) - Math.min(b.low, prev);
  }, 0) / 14;
  const stop = window[14].close - 2 * atr;
  return { atr, stop: atr > 0 && stop > 0 ? stop : null };
}
export function reference(series: Candle[], nowWib: number) {
  const bars = series.filter(
    (b) =>
      day(b.time) < day(nowWib) ||
      (day(b.time) === day(nowWib) && nowWib % 86400 >= 985 * 60),
  );
  if (bars.length < 6)
    throw Error("Riwayat IHSG kurang. Coba lagi setelah data tersedia.");
  const last = bars.at(-1)!;
  const mean = bars.slice(-20).reduce((sum,b) => sum + b.close, 0) / 20;
  const five = ret(last.close, bars.at(-6)!.close);
  const regime = bars.length < 20 ? "Belum cukup data"
    : last.close > mean && five > 0 ? "Bullish"
    : last.close < mean && five < 0 ? "Bearish" : "Sideways";
  if (nowWib - last.time > 7 * 86400)
    throw Error("IHSG lebih dari tujuh hari. Peringkat baru ditunda.");
  return {
    date: day(last.time),
    baseDate: day(bars.at(-6)!.time),
    index: last.close,
    change: ret(last.close, bars.at(-2)!.close),
    five, regime,
  };
}
export type Base = ReturnType<typeof reference>;
export function technicalScore(input: Input, base: Base, asOf?: number) {
  const { board } = input;
  if (board === "Pemantauan Khusus") throw Error("Papan pemantauan khusus");
  const bars = asOf !== undefined && day(asOf) === base.date
    ? input.daily.filter(b => b.time <= asOf)
    : input.daily.filter(b => day(b.time) <= base.date);
  const last = bars.at(-1);
  if (!last || day(last.time) !== base.date)
    throw Error("Tanggal harga berbeda dari IHSG");
  if (bars.length < 21 || day(bars.at(-6)!.time) !== base.baseDate)
    throw Error("Riwayat harga belum sebanding");
  const prior = bars.slice(-21, -1),
    avg = prior.reduce((n, b) => n + b.volume, 0) / 20;
  if (!(avg > 0 && last.volume > 0)) throw Error("Volume tidak tersedia");
  const { fast, slow, rsi } = trend(bars),
    ratio = last.volume / avg;
  const vs = ret(last.close, bars.at(-6)!.close) - base.five;
  const high = Math.max(...prior.map((b) => b.high)),
    low = Math.min(...prior.map((b) => b.low));
  const delta = ret(last.close, prior.at(-1)!.close);
  const technical: [string, string, number, number][] = [
    [
      "Tren EMA 9 > 21",
      fmt(fast) + " / " + fmt(slow),
      fast > slow ? 25 : 0,
      25,
    ],
    ["Tutup di atas EMA 21", fmt(last.close), last.close > slow ? 20 : 0, 20],
    ["Selisih vs IHSG · 5 sesi", fmt(vs) + " pp", vs > 0 ? 20 : 0, 20],
    [
      "Harga naik & RVOL ≥ 1,2×",
      fmt(ratio) + "×",
      delta > 0 && ratio >= 1.2 ? 20 : 0,
      20,
    ],
    ["RSI 14 · 50–70", fmt(rsi), rsi >= 50 && rsi <= 70 ? 15 : 0, 15],
  ];
  const tech = technical.reduce((n, x) => n + x[2], 0);
  const atr = riskLevels(bars)?.atr;
  const stretch = atr && atr > 0 ? (last.close - slow) / atr : null;
  return { bars, last, delta, technical, tech, high, low, ratio, vs, stretch };
}
export function entryStatus(stretch: number | null) {
  if (stretch === null || !Number.isFinite(stretch)) return "ATR tidak valid";
  if (stretch < 0) return "Di bawah tren";
  return stretch > 1.5 ? "Jangan kejar" : "Dalam rentang";
}
export function valuation(price: number, y: Annual) {
  const n = y.OrdinarySharesNumber;
  if (y.currency !== "IDR" || !n || n <= 0 || !Number.isFinite(price*n) || price <= 0) return null;
  const multiple = (value?: number) => value && value > 0 && Number.isFinite(value) ? price*n/value : null;
  return { per: multiple(y.NetIncome), pbv: multiple(y.StockholdersEquity) };
}

export function fundamentalScore(annual: Annual[], date: string) {
  const [y, p] = annual
    .filter((a) => a.end <= date)
    .sort((a, b) => b.end.localeCompare(a.end));
  if (
    !y ||
    !p ||
    !y.currency ||
    y.currency !== p.currency ||
    y.end.slice(4) !== p.end.slice(4) ||
    +y.end.slice(0, 4) - +p.end.slice(0, 4) !== 1
  )
    throw Error("Dua laporan tahunan belum sebanding");
  if (Date.parse(date) - Date.parse(y.end) > 548 * 86400000)
    throw Error("Laporan lebih dari 18 bulan");
  const a = y.NetIncome,
    b = p.NetIncome,
    e = y.StockholdersEquity,
    f = p.StockholdersEquity;
  if (
    a == null ||
    b == null ||
    !e ||
    !f ||
    e <= 0 ||
    f <= 0 ||
    ![a, b, e, f].every(Number.isFinite)
  )
    throw Error("Laba atau ekuitas tidak memenuhi syarat");
  const roe = (200 * a) / (e + f),
    growth = b > 0 ? ret(a, b) : null;
  const fundamental: [string, string, number, number][] = [
    [
      "Laba bersih positif",
      fmt(a / 1e9) + " M " + y.currency,
      a > 0 ? 30 : 0,
      30,
    ],
    [
      "ROE · ekuitas rata-rata",
      pct(roe),
      roe >= 15 ? 40 : roe >= 8 ? 25 : roe > 0 ? 10 : 0,
      40,
    ],
    [
      "Pertumbuhan laba YoY",
      growth === null ? "Basis ≤ 0" : pct(growth),
      growth === null ? 0 : growth >= 10 ? 30 : growth > 0 ? 15 : 0,
      30,
    ],
  ];
  const fund = fundamental.reduce((n, x) => n + x[2], 0);
  return { y, fund, fundamental, roe, growth };
}

export function combinedScore(technical: number, fundamental: number) {
  return (65 * technical + 35 * fundamental) / 100;
}

export function score(input: Input, base: Base) {
  const { code, annual } = input;
  const { bars, last, delta, technical, tech, high, low, ratio, vs, stretch } = technicalScore(input, base);
  const { y, fund, fundamental, roe, growth } = fundamentalScore(annual, base.date);
  return {
    code,
    price: last.close,
    stretch,
    risk: riskLevels(bars),
    valuation: valuation(last.close, y),
    delta,
    tech,
    fund,
    total: combinedScore(tech, fund),
    technical,
    fundamental,
    high,
    low,
    ratio,
    vs,
    year: y.end,
    roe,
    growth,
    trail: bars.slice(-21).map((b) => b.close),
  };
}
export type Rating = ReturnType<typeof score>;
export function rank(rows: Rating[]) {
  return [...rows].sort(
    (a, b) =>
      b.total - a.total ||
      b.tech - a.tech ||
      b.vs - a.vs ||
      a.code.localeCompare(b.code),
  );
}
