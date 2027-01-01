import { trend, type Candle } from "./engine";
type Year = {
  end: string;
  currency: string;
  NetIncome?: number;
  StockholdersEquity?: number;
  TotalRevenue?: number;
  TotalAssets?: number;
  BasicEPS?: number;
  OperatingCashFlow?: number;
};
type Evidence = {
  label: string;
  value: string;
  end: string;
  observed: string;
  url: string;
  title: string;
};
export type Report = {
  code: string;
  daily: Candle[];
  annual: Year[];
  bank: Evidence[];
};
const f = (v?: number) =>
  v == null || !Number.isFinite(v)
    ? "—"
    : v.toLocaleString("id-ID", { maximumFractionDigits: 2 });
const pct = (v?: number) => (v == null ? "—" : f(v) + "%");
const change = (a?: number, b?: number) =>
  a != null && b != null && b > 0 ? 100 * (a / b - 1) : undefined;
export const dayOf = (x: number) =>
  new Date(x * 1000).toISOString().slice(0, 10);
export function Fundamentals({
  data,
  compact = false,
}: {
  data: Report;
  compact?: boolean;
}) {
  const [y, prev] = data.annual;
  const growth =
    y &&
    prev &&
    prev.currency === y.currency &&
    Number(y.end.slice(0, 4)) - Number(prev.end.slice(0, 4)) === 1
      ? change(y.NetIncome, prev.NetIncome)
      : undefined;
  const roe =
    y?.NetIncome != null &&
    y.StockholdersEquity &&
    prev?.StockholdersEquity &&
    y.currency === prev.currency &&
    Number(y.end.slice(0, 4)) - Number(prev.end.slice(0, 4)) === 1 &&
    y.StockholdersEquity > 0 &&
    prev.StockholdersEquity > 0
      ? (200 * y.NetIncome) / (y.StockholdersEquity + prev.StockholdersEquity)
      : undefined;
  if (compact)
    return (
      <div>
        {y
          ? "FY " + y.end + " · Laba YoY " + pct(growth) + " · ROE " + pct(roe)
          : "Laporan tahunan belum tersedia"}
      </div>
    );
  const metrics = [
    ["Pendapatan", "TotalRevenue"],
    ["Laba bersih", "NetIncome"],
    ["Ekuitas", "StockholdersEquity"],
    ["Aset", "TotalAssets"],
    ["Arus kas operasi", "OperatingCashFlow"],
    ["EPS dasar", "BasicEPS"],
  ] as const;
  return (
    <>
      {y ? (
        <>
          <div className="stats">
            {[
              [
                "Laba bersih · miliar " + y.currency,
                f(y.NetIncome == null ? undefined : y.NetIncome / 1e9),
              ],
              ["Perubahan laba YoY", pct(growth)],
              ["ROE · ekuitas rata-rata", pct(roe)],
              [
                "Aset · miliar " + y.currency,
                f(y.TotalAssets == null ? undefined : y.TotalAssets / 1e9),
              ],
            ].map(([k, v]) => (
              <section key={k}>
                {k}
                <h1>{v}</h1>
              </section>
            ))}
          </div>
          <section>
            <h2>Laporan tahunan · {data.code}</h2>
            <table>
              <thead>
                <tr>
                  <th>Miliar, kecuali EPS</th>
                  {data.annual.map((a) => (
                    <th key={a.end + a.currency}>
                      {a.end} · {a.currency}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {metrics.map(([label, key]) => (
                  <tr key={key}>
                    <td>{label}</td>
                    {data.annual.map((a) => (
                      <td key={a.end + a.currency}>
                        {a[key] == null
                          ? "—"
                          : f(a[key]! / (key === "BasicEPS" ? 1 : 1e9))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              {growth == null
                ? "Pertumbuhan laba tidak dapat dibandingkan."
                : "Laba bersih " +
                  (growth >= 0 ? "naik " : "turun ") +
                  pct(Math.abs(growth)) +
                  " dibanding tahun sebelumnya."}{" "}
              Tanda — berarti data tidak tersedia.
            </p>
            <a
              href={
                "https://finance.yahoo.com/quote/" +
                data.code +
                ".JK/financials/"
              }
              target="_blank"
              rel="noreferrer"
            >
              Yahoo Finance ↗
            </a>{" "}
            · Tanggal menunjukkan akhir periode, bukan tanggal publikasi. Tidak
            digunakan untuk backtest.
          </section>
        </>
      ) : (
        <p>Laporan tahunan tidak tersedia.</p>
      )}
      {!!data.bank.length && (
        <section className="bank">
          <h2>Indikator bank · arsip lokal</h2>
          <table>
            <thead>
              <tr>
                <th>Rasio</th>
                <th>Nilai</th>
                <th>Periode</th>
                <th>Dicatat</th>
                <th>Dokumen emiten</th>
              </tr>
            </thead>
            <tbody>
              {data.bank.map((a, i) => (
                <tr key={i}>
                  <td>{a.label}</td>
                  <td>{a.value}%</td>
                  <td>{a.end}</td>
                  <td>{a.observed}</td>
                  <td>
                    <a href={a.url} target="_blank" rel="noreferrer">
                      {a.title} ↗
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
export function DailyBrief({ bars,frame }: { bars: Candle[];frame?:string }) {
  if (bars.length < 21) return <section><h2>Tren · {frame}</h2><p>Butuh 21 candle untuk menghitung semua indikator. Tersedia {bars.length} candle.</p></section>;
  const t = trend(bars),
    last = bars.at(-1)!,
    prev = bars.slice(-21, -1);
  const hi = Math.max(...prev.map((x) => x.high)),
    lo = Math.min(...prev.map((x) => x.low)),
    avg = prev.reduce((n, x) => n + x.volume, 0) / 20;
  return (
    <section>
      <h2>Tren · {frame}</h2>
      <p>
        Penutupan {f(last.close)}{" "}
        {last.close > hi
          ? "di atas"
          : last.close < lo
            ? "di bawah"
            : "di dalam"}{" "}
        rentang 20 candle sebelumnya.
      </p>
      {Object.entries({
        "Tertinggi 20 candle": f(hi),
        "Terendah 20 candle": f(lo),
        "EMA 9": f(t.fast),
        "EMA 21": f(t.slow),
        "RSI 14": f(t.rsi),
        "Volume / rata-rata 20 candle": avg ? f(last.volume / avg) + "×" : "—",
      }).map(([k, v]) => (
        <p className="metric" key={k}>
          {k}
          <b>{v}</b>
        </p>
      ))}
      <small>
        {t.fast > t.slow
          ? "EMA pendek di atas EMA panjang"
          : "EMA pendek ≤ EMA panjang"}
      </small>
    </section>
  );
}
