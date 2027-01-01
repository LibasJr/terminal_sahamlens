export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};
export const triggers = [
  "ORB",
  "Breakout",
  "VWAP Reclaim",
  "Volume Spike",
  "Momentum",
];
export function analyze<T extends Candle>(code: string, b: T[], blocked = "") {
  const z = b.at(-1)!,
    prev = b.slice(-21, -1),
    level = prev.reduce((n, x) => Math.max(n, x.high), 0);
  const avg = prev.reduce((n, x) => n + x.volume, 0) / 20,
    r = avg ? z.volume / avg : 0;
  const p = z.close,
    d = (p / b[0].open - 1) * 100;
  let v = 0,
    vol = 0;
  for (const bar of b) {
    v += bar.close * bar.volume;
    vol += bar.volume;
  }
  const vw = v / (vol || 1),
    priorVW = (v - z.volume * p) / (vol - z.volume || 1);
  const last = b.at(-2)?.close ?? p,
    minute = Math.floor(z.time / 60) % 1440;
  const range = b.slice(0, 15),
    opening = range.reduce((h, x) => Math.max(h, x.high), 0);
  const validOpen =
    range.length === 15 &&
    range.every(
      (x, i) => x.time === Math.floor(z.time / 86400) * 86400 + (540 + i) * 60,
    );
  const continuous =
    prev.length === 20 &&
    prev.every((x, i) => x.time === z.time - (20 - i) * 60);
  let setup = "Pantau",
    reason = "Belum ada kondisi yang terpenuhi.",
    cancel = 0;
  if (blocked) {
    setup = blocked;
    reason =
      blocked === "Tertunda"
        ? "Candle terlalu lama atau koneksi terganggu."
        : "Papan pemantauan khusus dikecualikan dari sinyal.";
  } else if (!continuous || !avg || !vw) {
    setup = "Data kurang";
    reason = "Butuh 21 menit berurutan dan rata-rata volume positif.";
  } else if (
    validOpen &&
    minute < 660 &&
    last <= opening &&
    p > opening &&
    r >= 1.5
  ) {
    setup = "ORB";
    cancel = opening;
    reason =
      "Harga melewati high 09.00–09.14 WIB sebelum 11.00 dengan RVOL ≥ 1,5×.";
  } else if (p > level && r >= 1.5) {
    setup = "Breakout";
    cancel = level;
    reason = "Harga melampaui high 20 menit sebelumnya dengan RVOL ≥ 1,5×.";
  } else if (last <= priorVW && p > vw && r >= 1.2) {
    setup = "VWAP Reclaim";
    cancel = vw;
    reason =
      "Penutupan kembali di atas VWAP setelah sebelumnya di bawah atau tepat pada VWAP. RVOL ≥ 1,2×.";
  } else if (r >= 2) {
    setup = "Volume Spike";
    reason =
      "Volume minimal dua kali rata-rata 20 menit sebelumnya. Alert volume tidak menunjukkan arah.";
  } else if (p > vw && p > last && r >= 1.5) {
    setup = "Momentum";
    cancel = vw;
    reason =
      "Harga naik dari menit sebelumnya, di atas VWAP, dengan RVOL ≥ 1,5×.";
  }
  return { code, b, p, d, v, vw, r, setup, reason, cancel, level, z };
}

export type Trade = {
  code: string;
  setup: string;
  time: number;
  entryTime: number;
  exitTime: number;
  entry: number;
  exit: number;
  net: number;
};
export function backtest(
  code: string,
  bars: Candle[],
  strategy: string,
  hold: number,
  cost: number,
) {
  if (!Number.isInteger(hold) || hold < 1 || !Number.isFinite(cost) || cost < 0)
    throw Error("Parameter tidak valid");
  const trades: Trade[] = [];
  let gaps = 0;
  for (let i = 20; i + hold < bars.length; i++) {
    const current = bars[i];
    if (current.time - bars[i - 20].time !== 1200) continue;
    const { setup } = analyze(code, bars.slice(0, i + 1));
    if (
      !triggers.includes(setup) ||
      (strategy !== "Semua" && setup !== strategy)
    )
      continue;
    const buy = bars[i + 1],
      sell = bars[i + hold];
    if (
      sell.time - current.time !== hold * 60 ||
      buy.volume <= 0 ||
      sell.volume <= 0 ||
      Math.floor(current.time / 86400) !== Math.floor(sell.time / 86400)
    ) {
      gaps++;
      continue;
    }
    trades.push({
      code,
      setup,
      time: current.time,
      entryTime: buy.time,
      exitTime: sell.time,
      entry: buy.open,
      exit: sell.close,
      net: 100 * (sell.close / buy.open - 1) - cost / 100,
    });
    i += hold - 1;
  }
  return { trades, gaps };
}
