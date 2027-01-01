import { useState as state, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  createChart,
  AreaSeries,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  type UTCTimestamp,
} from "lightweight-charts";
import {
  House,
  Search,
  Activity,
  LayoutGrid,
  Star,
  Settings,
  BookOpen,
  FlaskConical,
  User,
  ExternalLink,
  Save,
} from "lucide-react";
import "./style.css";
type Bar = {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};
type Market = Record<string, Bar[]>;
const fmt = (x: number) =>
  x.toLocaleString("id-ID", { maximumFractionDigits: 2 });
const green = "#20e28d",
  red = "#ff606e";
const codes = [
  "BBCA",
  "BBRI",
  "BMRI",
  "TLKM",
  "ASII",
  "UNVR",
  "ICBP",
  "INDF",
  "ANTM",
  "PGAS",
];
const names = [
  "Bank Central Asia",
  "Bank Rakyat Indonesia",
  "Bank Mandiri",
  "Telkom Indonesia",
  "Astra International",
  "Unilever Indonesia",
  "Indofood CBP",
  "Indofood",
  "Aneka Tambang",
  "Perusahaan Gas Negara",
];
function demo(i: number): Bar[] {
  const last = [
      9250, 4860, 6125, 3070, 5175, 2930, 12825, 6450, 1715, 1430, 7250,
    ][i],
    tick = i === 10 ? 1 : last >= 5000 ? 25 : last >= 2000 ? 10 : 5;
  const start = [
    9100, 4800, 6050, 3090, 5150, 2880, 12700, 6400, 1670, 1440, 7189,
  ][i];
  let close = start;
  return Array.from({ length: 85 }, (_, k) => {
    const open = close;
    close =
      k === 84
        ? last
        : Math.round(
            (start + ((last - start) * k) / 84) / tick +
              Math.sin(k * 0.19 + i) * 1.2 +
              Math.sin(k * 7.8 + i) * 0.8,
          ) * tick;
    if (i === 10 && k < 84)
      close = Math.round(
        start +
          56 * Math.sqrt(k / 84) +
          (6 * k) / 84 +
          4 * Math.sin(k * 0.22) +
          2 * Math.sin(k * 1.97) +
          1.2 * Math.cos(k * 4),
      );
    if (i === 0 && k >= 63 && k < 84) close = Math.min(9200, close);
    return {
      time: (Date.UTC(2027, 0, 4, 9, k) / 1000) as UTCTimestamp,
      open,
      close,
      high: Math.max(open, close) + (Math.sin(k * 33 + i) > 0.22 ? tick : 0),
      low: Math.min(open, close) - (Math.cos(k * 24 + i) > 0.15 ? tick : 0),
      volume:
        Math.round((1 + Math.sin(k * 0.85 + i) * 0.4) * 100000) *
        (k === 84 ? 2 : 1),
    };
  });
}
const sample: Market = Object.fromEntries(codes.map((c, i) => [c, demo(i)])),
  index = demo(10);
function analyze(code: string, b: Bar[]) {
  const z = b.at(-1)!,
    prev = b.slice(-21, -1),
    level = Math.max(...prev.map((x) => x.high)),
    avg = prev.reduce((s, x) => s + x.volume, 0) / 20,
    r = avg ? z.volume / avg : 0;
  const p = z.close,
    d = (p / b[0].open - 1) * 100,
    v = b.reduce((s, x) => s + x.volume * x.close, 0),
    vw = v / (b.reduce((s, x) => s + x.volume, 0) || 1);
  const setup =
    !avg || !vw
      ? "Data kurang"
      : p > level && r >= 1.5
        ? "Breakout"
        : r >= 2
          ? "Volume Spike"
          : p > vw && r >= 1.5
            ? "Momentum"
            : "Pantau";
  return { code, b, p, d, v, vw, r, setup, level, z };
}
const clock = (t: number) => new Date(t * 1000).toISOString().slice(11, 16);
function Plot({
  data,
  area = false,
  step = 1,
  vwap = false,
}: {
  data: Bar[];
  area?: boolean;
  step?: number;
  vwap?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const chart = createChart(ref.current!, {
      autoSize: true,
      layout: { background: { color: "#09121e" }, textColor: "#cedae8" },
      grid: {
        vertLines: { color: "#203043" },
        horzLines: { color: "#203043" },
      },
      timeScale: { timeVisible: true, secondsVisible: false },
      localization: { locale: "id-ID" },
    });
    const bars: Bar[] = [];
    for (const x of data) {
      const t = (Math.floor(x.time / (60 * step)) * 60 * step) as UTCTimestamp,
        a = bars.at(-1);
      if (!a || a.time !== t) bars.push({ ...x, time: t });
      else {
        a.high = Math.max(a.high, x.high);
        a.low = Math.min(a.low, x.low);
        a.close = x.close;
        a.volume += x.volume;
      }
    }
    if (area)
      chart
        .addSeries(AreaSeries, {
          lineColor: green,
          topColor: "#00de8555",
          bottomColor: "#00de8503",
          lineWidth: 3,
        })
        .setData(bars.map((x) => ({ time: x.time, value: x.close })));
    else {
      chart
        .addSeries(CandlestickSeries, {
          upColor: green,
          downColor: red,
          borderVisible: false,
          wickUpColor: green,
          wickDownColor: red,
          priceFormat: { type: "price", precision: 0, minMove: 1 },
        })
        .setData(bars);
      chart
        .priceScale("right")
        .applyOptions({ scaleMargins: { top: 0.07, bottom: 0.24 } });
      const vol = chart.addSeries(HistogramSeries, {
        priceScaleId: "vol",
        priceFormat: { type: "volume" },
        priceLineVisible: false,
      });
      vol.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      vol.setData(
        bars.map((x) => ({
          time: x.time,
          value: x.volume,
          color: (x.close >= x.open ? green : red) + "99",
        })),
      );
      if (vwap) {
        let sum = 0,
          n = 0;
        const line = new Map<UTCTimestamp, number>();
        for (const x of data) {
          sum += x.close * x.volume;
          n += x.volume;
          if (n)
            line.set(
              (Math.floor(x.time / (60 * step)) * 60 * step) as UTCTimestamp,
              sum / n,
            );
        }
        chart
          .addSeries(LineSeries, {
            color: "#ffc735",
            lineWidth: 2,
            priceLineVisible: false,
          })
          .setData(Array.from(line, ([time, value]) => ({ time, value })));
      }
    }
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [data, area, step, vwap]);
  return <div className="plot" ref={ref} />;
}
function Spark({ bars }: { bars: Bar[] }) {
  const a = bars.slice(-85).map((x) => x.close),
    l = Math.min(...a),
    h = Math.max(...a);
  return (
    <svg viewBox="0 0 90 34" className="spark">
      <polyline
        fill="none"
        stroke={a.at(-1)! >= a[0] ? green : red}
        strokeWidth="2"
        points={a
          .map((x, i) =>
            [
              (i * 89) / (a.length - 1),
              30 - (26 * (x - l)) / (h - l || 1),
            ].join(","),
          )
          .join(" ")}
      />
    </svg>
  );
}
function read(k: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(k) || "[]");
  } catch {
    return [];
  }
}
function store(k: string, v: string[]) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    alert("Penyimpanan hanya untuk sesi ini");
  }
}
function Planner({
  code,
  p,
  save,
}: {
  code: string;
  p: number;
  save: (s: string) => void;
}) {
  const tick =
    p >= 5000 ? 25 : p >= 2000 ? 10 : p >= 500 ? 5 : p >= 200 ? 2 : 1;
  const [inputs, set] = state([
    String(p),
    String(p - 4 * tick),
    String(p + 8 * tick),
    "",
    "",
    "",
  ]);
  const [a, b, t, m, r, c] = inputs.map(Number),
    lots = Math.floor(Math.min(m / (a + c), r / (a - b + c)) / 100);
  const valid =
    inputs.every((x) => x !== "" && Number.isFinite(+x) && +x >= 0) &&
    b > 0 &&
    a > b &&
    t > a + c &&
    lots > 0 &&
    Number.isSafeInteger(lots);
  return (
    <section>
      <h2>Rencana Transaksi</h2>
      {[
        "Harga masuk",
        "Stop",
        "Target",
        "Modal (Rp)",
        "Risiko (Rp)",
        "Biaya + selisih / saham",
      ].map((x, i) => (
        <label key={x}>
          {x}
          <input
            type="number"
            min="0"
            value={inputs[i]}
            onChange={(e) =>
              set(inputs.map((v, j) => (j === i ? e.target.value : v)))
            }
          />
        </label>
      ))}
      <hr />
      Lot estimasi <b>{valid ? fmt(lots) : "—"}</b>
      <p>
        Risiko estimasi {valid ? "Rp " + fmt(lots * 100 * (a - b + c)) : "—"}
      </p>
      <button
        disabled={!valid}
        className="primary"
        onClick={() =>
          save(
            [
              code,
              "Masuk " + a,
              "Stop " + b,
              "Target " + t,
              lots + " lot",
            ].join(" · "),
          )
        }
      >
        <Save size={17} /> Simpan Rencana
      </button>
    </section>
  );
}
function App() {
  const [market, setMarket] = state(sample),
    [page, go] = state(0),
    [code, pick] = state("BBCA"),
    [fav, f] = state(() => read("lensFav")),
    [plans, save] = state(() => read("lensPlans")),
    [filter, filterBy] = state("Semua"),
    [min, m] = state(0),
    [step, interval] = state(1),
    [vw, toggle] = state(true),
    [error, msg] = state("");
  const sim = market === sample,
    all = Object.entries(market).map(([k, b]) => analyze(k, b));
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.ctrlKey && e.key === "k") {
        e.preventDefault();
        search.current?.focus();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  function open(i: number, k = code) {
    go(i);
    pick(k);
    filterBy("Semua");
    m(0);
  }
  const signals = all.filter(
    (x) => !["Pantau", "Data kurang"].includes(x.setup),
  );
  const rows =
    page === 4
      ? all.filter((x) => fav.includes(x.code))
      : page === 1 || page === 2
        ? (page === 2 ? signals : all).filter(
            (x) => (filter === "Semua" || x.setup === filter) && x.r >= min,
          )
        : all;
  const s = rows.find((x) => x.code === code) || rows[0] || all[0];
  const delta = (n: number) => (
    <span className={n >= 0 ? "gain" : "loss"}>
      {n > 0 ? "+" : ""}
      {fmt(n)}%
    </span>
  );
  function list(items: typeof all, signal = false) {
    return !items.length ? (
      <p>Belum ada hasil. Periksa filter atau daftar pantauan.</p>
    ) : (
      <table>
        <thead>
          <tr>
            {(signal
              ? ["Waktu", "Kode", "Setup", "Harga", "Perubahan"]
              : [
                  "Kode",
                  "Harga",
                  "%",
                  "RVOL",
                  "Nilai (Rp)",
                  "Intraday",
                  "Setup",
                ]
            ).map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((x) => (
            <tr
              key={x.code}
              className={page && x.code === s.code ? "active" : ""}
              onClick={() =>
                page === 1 || page === 2
                  ? pick(x.code)
                  : open(signal ? 2 : 3, x.code)
              }
            >
              {signal && <td>{clock(x.z.time)}</td>}
              <td>
                {!signal && (
                  <button
                    className="star"
                    aria-label={"Favorit " + x.code}
                    onClick={(e) => {
                      e.stopPropagation();
                      const a = fav.includes(x.code)
                        ? fav.filter((v) => v !== x.code)
                        : [...fav, x.code];
                      f(a);
                      store("lensFav", a);
                    }}
                  >
                    <Star
                      size={17}
                      fill={fav.includes(x.code) ? "#ffc234" : "none"}
                    />
                  </button>
                )}
                <b>{x.code}</b>
              </td>
              {signal && <td>{x.setup}</td>}
              <td>{fmt(x.p)}</td>
              <td>{delta(x.d)}</td>
              {!signal && (
                <>
                  <td>{fmt(x.r)}×</td>
                  <td>{fmt(x.v / 1e9)} M</td>
                  <td>
                    <Spark bars={x.b} />
                  </td>
                  <td>{x.setup}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  const title = (
    <h1>
      <b>{s.code}</b>　{fmt(s.p)}　{delta(s.d)}
    </h1>
  );
  const pages = [
    "Dashboard",
    "Scanner",
    "Signal",
    "Workspace",
    "Watchlist",
    "Jurnal",
    "Pengaturan",
  ];
  const tick = s.p >= 5000 ? 25 : s.p >= 2000 ? 10 : 5;
  async function load(file: File) {
    try {
      const res = await fetch("/api/bars", { method: "POST", body: file }),
        data = await res.json();
      if (!res.ok) throw Error(data.detail);
      setMarket(data);
      open(0, Object.keys(data)[0]);
      msg("");
    } catch (e) {
      msg(String(e));
    }
  }
  return (
    <>
      <header>
        <strong>
          <i>ϟ</i> SahamLens
        </strong>
        <input
          ref={search}
          list="codes"
          placeholder="⚲   Cari saham…      Ctrl K"
          onChange={(e) => {
            const k = e.target.value.toUpperCase();
            if (Object.hasOwn(market, k)) {
              open(3, k);
              e.target.value = "";
            }
          }}
        />
        <datalist id="codes">
          {all.map((x) => (
            <option key={x.code}>{x.code}</option>
          ))}
        </datalist>
        <mark>
          <FlaskConical size={17} />
          {sim ? "SIMULASI" : "CSV HISTORIS"}
        </mark>
        {clock(s.z.time)} WIB <User />
      </header>
      <nav>
        {[House, Search, Activity, LayoutGrid, Star, BookOpen, Settings].map(
          (Icon, i) => (
            <button
              key={i}
              className={page === i ? "active" : ""}
              onClick={() => open(i, s.code)}
            >
              <Icon size={20} />
              {pages[i]}
            </button>
          ),
        )}
      </nav>
      <main>
        {page === 0 && (
          <>
            <h1>
              Ringkasan Pasar　<small>{sim ? "Sesi 1" : "Data impor"}</small>
            </h1>
            {sim && (
              <>
                <div className="stats">
                  {["IHSG", "Nilai transaksi", "Net asing", "Naik / Turun"].map(
                    (x, i) => (
                      <section key={x}>
                        {x}
                        <h1>
                          {
                            [
                              "7.250,00",
                              "Rp 5,84 T",
                              "+Rp 432,17 M",
                              "↑ 412  ↓ 234",
                            ][i]
                          }
                        </h1>
                        {
                          [
                            "+61,00 (+0,85%)",
                            "+12,5% vs kemarin",
                            "Beli bersih",
                            "160 tetap",
                          ][i]
                        }
                        {i < 3 && (
                          <Spark bars={[index, sample.BBRI, sample.BMRI][i]} />
                        )}
                      </section>
                    ),
                  )}
                </div>
                <div className="grid">
                  <section>
                    <h2>
                      IHSG　7.250,00　<b>+61,00 (+0,85%)</b>
                    </h2>
                    <Plot data={index} area />
                  </section>
                  <section>
                    <h2>Kinerja Sektor</h2>
                    <div className="heat">
                      {[
                        "Perbankan",
                        "Konsumsi",
                        "Telekomunikasi",
                        "Infrastruktur",
                        "Properti",
                        "Pertambangan",
                        "Energi",
                        "Industri Dasar",
                        "Aneka Industri",
                        "Kesehatan",
                        "Teknologi",
                      ].map((x, i) => (
                        <div
                          key={x}
                          style={{
                            background:
                              "#" +
                              [
                                "078a40",
                                "07954a",
                                "087a40",
                                "07924a",
                                "087f45",
                                "dc3949",
                                "b02a3c",
                                "087641",
                                "0a6138",
                                "ac2c40",
                                "105939",
                              ][i],
                          }}
                        >
                          {x}
                          <strong>
                            {
                              [
                                "+1,72",
                                "+1,08",
                                "+0,97",
                                "+1,34",
                                "+0,86",
                                "−0,56",
                                "−0,73",
                                "+0,62",
                                "+0,48",
                                "−0,42",
                                "+0,19",
                              ][i]
                            }
                            %
                          </strong>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              </>
            )}
            <div className="grid bottom">
              <section>
                <h2>Saham Teraktif</h2>
                {list([...all].sort((a, b) => b.v - a.v).slice(0, 5))}
              </section>
              <section>
                <h2>
                  Signal Terbaru
                  <button onClick={() => open(2)}>Lihat semua →</button>
                </h2>
                {list(signals.slice(0, 5), true)}
              </section>
            </div>
          </>
        )}
        {(page === 1 || page === 2) && (
          <div className={"grid scan p" + page}>
            <div>
              <h1>{page === 1 ? "Scanner Saham" : "Pusat Signal"}</h1>
              <div className="tools">
                {["Semua", "Momentum", "Breakout", "Volume Spike"].map((x) => (
                  <button
                    key={x}
                    className={filter === x ? "active" : ""}
                    onClick={() => filterBy(x)}
                  >
                    {x}
                  </button>
                ))}
                {page === 1 && (
                  <select value={min} onChange={(e) => m(+e.target.value)}>
                    {[0, 1.5, 2, 3].map((x) => (
                      <option key={x} value={x}>
                        RVOL ≥ {fmt(x)}×
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <section>{list(rows, page === 2)}</section>
            </div>
            {!!rows.length && (
              <section>
                {title}
                {names[codes.indexOf(s.code)]}　{s.setup}
                <Plot data={s.b} />
                <h2>Detail kondisi</h2>
                {page === 2 && (
                  <p className="reason">
                    {s.setup === "Breakout"
                      ? "Penutupan melampaui high 20 candle sebelumnya dan RVOL ≥ 1,5×."
                      : s.setup === "Volume Spike"
                        ? "Volume minimal dua kali rata-rata 20 candle sebelumnya."
                        : "Penutupan di atas VWAP dan RVOL ≥ 1,5×."}
                  </p>
                )}
                <p>
                  Volume relatif　<b>{fmt(s.r)}×</b>
                </p>
                <p>
                  High 20 candle sebelumnya　<b>{fmt(s.level)}</b>
                </p>
                <p>
                  VWAP estimasi　<b>{s.vw ? fmt(s.vw) : "—"}</b>
                </p>
                <button className="primary" onClick={() => open(3, s.code)}>
                  <ExternalLink size={18} /> Buka Workspace
                </button>
              </section>
            )}
          </div>
        )}
        {page === 3 && (
          <>
            {title}
            <div className="grid work">
              <section>
                <div className="tools">
                  {[1, 5, 15, 30, 60].map((x) => (
                    <button
                      key={x}
                      className={step === x ? "active" : ""}
                      onClick={() => interval(x)}
                    >
                      {x}m
                    </button>
                  ))}
                  <label>
                    <input
                      type="checkbox"
                      checked={vw}
                      onChange={() => toggle(!vw)}
                    />{" "}
                    VWAP
                  </label>
                </div>
                <Plot data={s.b} step={step} vwap={vw} />
              </section>
              <Planner
                key={s.code}
                code={s.code}
                p={s.p}
                save={(line) => {
                  const a = [
                    (sim ? "Simulasi" : "CSV") + " · " + line,
                    ...plans,
                  ];
                  save(a);
                  store("lensPlans", a);
                  go(5);
                }}
              />
            </div>
            {sim && (
              <div className="grid p2">
                {["Order Book", "Running Trade"].map((x, j) => (
                  <section key={x}>
                    <h2>
                      {x}　<b>{s.code}</b>
                    </h2>
                    <table>
                      <thead>
                        <tr>
                          {(j
                            ? ["Waktu", "Harga", "Lot", "Nilai (Rp)"]
                            : ["Bid Lot", "Bid", "Ask", "Ask Lot"]
                          ).map((v) => (
                            <th key={v}>{v}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {[0, 1, 2, 3, 4].map((i) => (
                          <tr key={i}>
                            {(j
                              ? [
                                  "10:24:0" + (7 - i),
                                  fmt(s.p - (i % 2) * tick),
                                  500 - i * 50,
                                  fmt(
                                    (500 - i * 50) *
                                      100 *
                                      (s.p - (i % 2) * tick),
                                  ),
                                ]
                              : [
                                  fmt(15420 - i * 734),
                                  fmt(s.p - i * tick),
                                  fmt(s.p + (i + 1) * tick),
                                  fmt(12500 + i * 813),
                                ]
                            ).map((v, k) => (
                              <td
                                className={j ? "" : k < 2 ? "gain" : "loss"}
                                key={k}
                              >
                                {v}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
        {page === 4 && (
          <section>
            <h1>Watchlist</h1>
            {list(rows)}
          </section>
        )}
        {page === 5 && (
          <section>
            <h1>Jurnal · Rencana tersimpan</h1>
            {plans.length
              ? plans.map((x, i) => <p key={i}>{x}</p>)
              : "Belum ada rencana."}
          </section>
        )}
        {page === 6 && (
          <section>
            <h1>Pengaturan · Data</h1>
            <p>
              CSV candle 1 menit WIB, minimal 21 baris per saham. Volume dalam
              saham.
            </p>
            <code>
              code,time,open,high,low,close,volume
              <br />
              BBCA,2027-01-04 09:00,9100,9150,9075,9125,100000
            </code>
            <p>
              {location.protocol === "file:" ? (
                "Jalankan FastAPI lokal untuk impor CSV."
              ) : (
                <input
                  type="file"
                  accept=".csv"
                  onChange={(e) =>
                    e.target.files?.[0] && load(e.target.files[0])
                  }
                />
              )}
            </p>
            {error}
            <button
              onClick={() => {
                setMarket(sample);
                open(0, "BBCA");
              }}
            >
              Kembali ke simulasi
            </button>
          </section>
        )}
        <footer>
          {sim
            ? "Data simulasi"
            : "CSV • " +
              new Date(s.z.time * 1000).toISOString().slice(0, 10)}{" "}
          · Perubahan sejak pembukaan data · Tanpa koneksi broker ·{" "}
          <a href="https://www.tradingview.com/">
            Lightweight Charts™ © TradingView, Inc.
          </a>
        </footer>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
