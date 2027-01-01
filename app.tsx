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
    b.length < 21 || !avg || !vw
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

  const [feed, start] = state(
      location.protocol !== "file:" && location.search === "?idx=1"
        ? codes.join(",")
        : "",
    ),
    [draft, type] = state(codes.join(",")),
    [online, connected] = state(false),
    [issue, warn] = state(""),
    [benchmark, bench] = state<Bar[]>([]),
    [now, tickTime] = state(Date.now() / 1000),
    [missing, missingSet] = state("");
  const local = location.protocol === "file:";
  const sim = market === sample;
  function stop() {
    start("");
    connected(false);
    warn("");
    missingSet("");
    bench([]);
  }
  useEffect(() => {
    if (!feed) return;
    const controller = new AbortController();
    let timer = 0;
    async function poll() {
      try {
        const res = await fetch(
          "/api/market?symbols=" + encodeURIComponent(feed),
          { signal: controller.signal, cache: "no-store" },
        );
        const data = await res.json();
        if (!res.ok) throw Error(data.detail);
        if (controller.signal.aborted) return;
        setMarket(data.stocks);
        bench(data.index);
        connected(true);
        warn("");
        tickTime(Date.now() / 1000);
        missingSet(Object.keys(data.errors).join(", "));
      } catch (e) {
        if (!controller.signal.aborted) warn(String(e));
      }
      if (!controller.signal.aborted) timer = window.setTimeout(poll, 60000);
    }
    poll();
    const clockTimer = setInterval(() => tickTime(Date.now() / 1000), 10000);
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearInterval(clockTimer);
    };
  }, [feed]);
  function connect() {
    const symbols = draft.toUpperCase().replaceAll(" ", "");
    if (
      !/^([A-Z]{4},){0,11}[A-Z]{4}$/.test(symbols) ||
      symbols.split(",").includes("IHSG")
    ) {
      msg("Gunakan 1–12 kode saham empat huruf, dipisah koma.");
      return;
    }
    msg("");
    warn("");
    start(symbols);
    open(0, symbols.split(",")[0]);
  }
  const stamp = (x: Bar) =>
    new Date(x.time * 1000).toISOString().slice(0, 16).replace("T", " ");
  const stale = (x: Bar) => {
    const age = now - (x.time - 25200 + 60);
    return !!issue || age > 120 || age < 0;
  };
  const all = Object.entries(market).map(([k, b]) => {
    const x = analyze(k, b);
    if (online) {
      if (stale(x.z)) x.setup = "Tertunda";
      else if (b.length < 21 || b.at(-21)!.time !== x.z.time - 1200)
        x.setup = "Data kurang";
    }
    return x;
  });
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
    (x) => !["Pantau", "Data kurang", "Tertunda"].includes(x.setup),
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
      <p>
        {online && signal && all.every((x) => stale(x.z))
          ? "Sinyal dijeda. Belum ada candle terbaru yang bisa dinilai."
          : "Belum ada hasil. Periksa filter atau daftar pantauan."}
      </p>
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
              {signal && (
                <td>
                  <span className="setup">{x.setup}</span>
                </td>
              )}
              <td>{fmt(x.p)}</td>
              <td>{delta(x.d)}</td>
              {!signal && (
                <>
                  <td>{fmt(x.r)}×</td>
                  <td>{fmt(x.v / 1e9)} M</td>
                  <td>
                    <Spark bars={x.b} />
                  </td>
                  <td>
                    <span className="setup">{x.setup}</span>
                  </td>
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
      stop();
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
          {feed ? "YAHOO · 1m" : sim ? "SIMULASI" : "CSV HISTORIS"}
        </mark>
        {clock(s.z.time)} WIB{" "}
        <button className="source" onClick={() => open(6)}>
          Sumber data
        </button>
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
        {feed && (
          <div className="notice">
            {issue
              ? issue + " • Pembaruan gagal"
              : online
                ? "Yahoo Finance • Cek tiap 60 detik • Latensi tidak terverifikasi"
                : "Mengambil data Yahoo Finance…"}
            {online && (
              <>
                {" · "}
                {s.code} • {stamp(s.z)} WIB{" "}
                {stale(s.z) && <em>Data lama · sinyal dijeda</em>}
              </>
            )}
            {missing && " • Tidak tersedia: " + missing}
          </div>
        )}
        {feed && !online && page < 5 ? (
          <section>
            <h2>Menunggu candle IDX</h2>
            <button onClick={() => open(6)}>Pengaturan sumber data</button>
          </section>
        ) : (
          <>
            {" "}
            {page === 0 && (
              <>
                <h1>
                  Ringkasan Pasar　
                  <small>
                    {online
                      ? "IDX · " + all.length + " saham"
                      : sim
                        ? "Sesi 1"
                        : "Data impor"}
                  </small>
                </h1>
                {sim && (
                  <>
                    <div className="stats">
                      {[
                        "IHSG",
                        "Nilai transaksi",
                        "Net asing",
                        "Naik / Turun",
                      ].map((x, i) => (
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
                            <Spark
                              bars={[index, sample.BBRI, sample.BMRI][i]}
                            />
                          )}
                        </section>
                      ))}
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

                {online && (
                  <>
                    <div className="stats">
                      {[
                        [
                          "IHSG",
                          benchmark.length ? fmt(benchmark.at(-1)!.close) : "—",
                        ],
                        [
                          "Nilai pantauan",
                          fmt(all.reduce((n, x) => n + x.v, 0) / 1e9) + " M",
                        ],
                        [
                          "Naik / Turun",
                          all.filter((x) => x.d > 0).length +
                            " / " +
                            all.filter((x) => x.d < 0).length,
                        ],
                        ["Sinyal aktif", signals.length],
                      ].map(([name, value], i) => (
                        <section key={name}>
                          {name}
                          <h1>{value}</h1>
                          {i === 0 && benchmark.length > 1 ? (
                            <Spark bars={benchmark} />
                          ) : null}
                        </section>
                      ))}
                    </div>
                    <div className="grid">
                      <section>
                        <h2>
                          IHSG{" · "}
                          {benchmark.length
                            ? stamp(benchmark.at(-1)!) + " WIB"
                            : "Tidak tersedia"}
                        </h2>
                        {benchmark.length > 0 && <Plot data={benchmark} area />}
                      </section>
                      <section>
                        <h2>Perubahan saham pantauan</h2>
                        <div className="tiles">
                          {all.map((x) => (
                            <button
                              key={x.code}
                              style={{
                                background:
                                  x.d === 0
                                    ? "#35485e"
                                    : x.d > 0
                                      ? "#087849"
                                      : "#ac3042",
                              }}
                              onClick={() => open(3, x.code)}
                            >
                              {x.code}
                              <strong>
                                {x.d > 0 ? "+" : ""}
                                {fmt(x.d)}%
                              </strong>
                              <small>
                                {stamp(x.z).slice(5)}{" "}
                                {stale(x.z) ? "· lama" : ""}
                              </small>
                            </button>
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
                    {["Semua", "Momentum", "Breakout", "Volume Spike"].map(
                      (x) => (
                        <button
                          key={x}
                          className={filter === x ? "active" : ""}
                          onClick={() => filterBy(x)}
                        >
                          {x}
                        </button>
                      ),
                    )}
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
                    <h2>
                      Detail kondisi　<small>{clock(s.z.time)} WIB</small>
                    </h2>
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
                    key={(online ? "market" : sim ? "demo" : "csv") + s.code}
                    code={s.code}
                    p={s.p}
                    save={(line) => {
                      const a = [
                        (online
                          ? "Yahoo " + stamp(s.z)
                          : sim
                            ? "Simulasi"
                            : "CSV") +
                          " · " +
                          line,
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
          </>
        )}{" "}
        {page === 6 && (
          <section>
            <h1>Pengaturan · Data</h1>
            <h2>Yahoo Finance · Bursa Indonesia</h2>
            <p>
              Harga penutupan candle 1 menit. Bisa tertunda. Simbol IHSG
              disertakan otomatis.
            </p>
            {local ? (
              <p>Buka melalui server lokal untuk mengaktifkan pembaruan.</p>
            ) : (
              <div className="tools">
                <input
                  aria-label="Daftar saham"
                  style={{ width: "55%" }}
                  value={draft}
                  onChange={(e) => type(e.target.value)}
                />
                <button className="active" onClick={connect}>
                  Pantau IDX
                </button>
              </div>
            )}
            <hr />
            <h2>Impor historis</h2>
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
                stop();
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
            : online
              ? "Yahoo Finance • estimasi dari candle 1 menit"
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
