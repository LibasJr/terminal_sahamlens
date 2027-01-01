import Daily from "./Daily";
import HistoryPanel from "./HistoryPanel";
import IssuerMaster from "./IssuerMaster";
import { Newspaper } from "lucide-react";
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
  ChartNoAxesCombined,
  Settings,
  BookOpen,
  FlaskConical,
  ExternalLink,
  Save,
} from "lucide-react";
import "./style.css";
import { Lab } from "./Lab";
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
const green = "#00d69d",
  red = "#ff5364";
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
import { phaseAt, sessionState, analyze, triggers, trend } from "./engine";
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
      layout: { background: { color: "#111923" }, textColor: "#a8bacd" },
      grid: {
        vertLines: { color: "#203043" },
        horzLines: { color: "#203043" },
      },
      timeScale: { timeVisible: step < 1440, secondsVisible: false },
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
import { DailyBrief, Fundamentals, dayOf, type Report } from "./Research";
import { Library } from "./Library";
function App() {
  const [history, records] = state<Market | null>(null),
    [origin, source] = state("CSV");
  const [report, setReport] = state<Report | null>(null),
    [problem, setProblem] = state(""),
    [revision, reload] = state(0);
  function fromDB(src: string, data: Market) {
    stop();
    source(src);
    records(data);
    setMarket(
      Object.fromEntries(
        Object.entries(data).map(([k, v]) => [
          k,
          v.filter(
            (b) =>
              Math.floor(b.time / 86400) === Math.floor(v.at(-1)!.time / 86400),
          ),
        ]),
      ),
    );
    open(6, Object.keys(data)[0]);
  }
  const [market, setMarket] = state(sample),
    [page, go] = state(
      location.search === "?report=1"
        ? 10
        : location.search === "?scanner=1"
          ? 1
          : 0,
    ),
    [code, pick] = state("BBCA"),
    [fav, f] = state(() => read("lensFav")),
    [plans, save] = state(() => read("lensPlans")),
    [filter, filterBy] = state("Semua"),
    [min, m] = state(0),
    [step, interval] = state(1),
    [vw, toggle] = state(true),
    [error, msg] = state("");

  const [feed, start] = state(
      location.protocol !== "file:" &&
        !import.meta.env.DEV &&
        location.search !== "?demo=1"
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

  const [directory, setDirectory] = state<
    Record<string, { name: string; board: string }>
  >({});
  const [running, run] = state(false),
    [cursor, move] = state(0),
    [failures, fail] = state<string[]>([]),
    [needle, query] = state(""),
    [sort, order] = state("Nilai"),
    [offset, turn] = state(0);
  const [preview, changePreview] = state(5),
    [board, chooseBoard] = state("Semua papan");
  const [daily, archive] = state<
    Record<string, { time: number; price: number; reason: string }>
  >({});
  const [elapsed, seconds] = state(0),
    [errors, setErrors] = state<Record<string, string>>({});
  const full = feed === "*";
  const wib = now + 25200,
    phase = phaseAt(wib);
  useEffect(() => {
    const t = setInterval(() => tickTime(Date.now() / 1000), 30000);
    return () => clearInterval(t);
  }, []);
  const total = Object.keys(directory).length;
  async function begin() {
    try {
      const res = await fetch("/api/universe"),
        data = await res.json();
      if (!res.ok) throw Error(data.detail);
      stop();
      setMarket(sample);
      setDirectory(data);
      move(0);
      fail([]);
      start("*");
      run(true);
      open(1);
    } catch (e) {
      warn(String(e));
    }
  }
  function stop() {
    records(null);

    source("CSV");
    archive({});
    seconds(0);
    setErrors({});
    run(false);
    chooseBoard("Semua papan");
    setDirectory({});
    move(0);
    fail([]);

    start("");
    connected(false);
    warn("");
    missingSet("");
    bench([]);
  }
  useEffect(() => {
    if (!feed) return;
    if (full) return;
    const controller = new AbortController();
    async function poll() {
      try {
        const res = await fetch(
          "/api/market?symbols=" + encodeURIComponent(feed),
          { signal: controller.signal, cache: "no-store" },
        );
        const data = await res.json();
        if (!res.ok) throw Error(data.detail);
        if (controller.signal.aborted) return;
        archive(data.daily || {});
        setErrors(data.errors || {});
        if (!Object.keys(data.stocks).length) {
          connected(false);
          throw Error("Data intraday tidak tersedia");
        }
        setMarket(data.stocks);
        bench(data.index);
        connected(true);
        warn("");
        tickTime(Date.now() / 1000);
        missingSet(Object.keys(data.errors).join(", "));
      } catch (e) {
        if (!controller.signal.aborted) warn(String(e));
      }
    }
    poll();
    return () => controller.abort();
  }, [feed, revision]);

  useEffect(() => {
    if (!full || !running) return;
    const ctrl = new AbortController();
    const symbols = Object.keys(directory);
    let timer = 0;
    async function batch(pos: number) {
      const started = performance.now();
      const group = symbols.slice(pos, pos + 24);
      try {
        const res = await fetch("/api/market?symbols=" + group.join(","), {
          cache: "no-store",
          signal: ctrl.signal,
        });
        const data = await res.json();
        if (ctrl.signal.aborted) return;
        if (
          JSON.stringify(data.errors || data.detail || "").includes("HTTP 429")
        )
          throw Error("Batas penyedia tercapai. Tunggu sebelum melanjutkan.");
        if (!res.ok && res.status !== 503) throw Error(data.detail);
        archive((old) => ({ ...old, ...data.daily }));
        setErrors((old) => ({ ...old, ...data.errors }));
        seconds((t) => t + (performance.now() - started) / 1000);
        if (res.ok && Object.keys(data.stocks).length) {
          setMarket((old) => ({
            ...(!pos || old === sample ? {} : old),
            ...data.stocks,
          }));
          connected(true);
          if (data.index.length) bench(data.index);
        }
        fail((old) => [
          ...old,
          ...group.filter((k) => !data.stocks?.[k] && !data.daily?.[k]),
        ]);
        tickTime(Date.now() / 1000);
        const next = pos + group.length;
        move(next);
        if (next < symbols.length)
          timer = window.setTimeout(() => batch(next), 100);
        else run(false);
      } catch (e) {
        if (!ctrl.signal.aborted) {
          warn(String(e));
          run(false);
        }
      }
    }
    batch(cursor);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [full, running, directory]);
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
    if (full || history) stop();
    reload((v) => v + 1);
    start(symbols);
    open(0, symbols.split(",")[0]);
  }
  const stamp = (x: Bar) =>
    new Date(x.time * 1000).toISOString().slice(0, 16).replace("T", " ");
  const stale = (x: Bar) =>
    !!issue ||
    !benchmark.length ||
    dayOf(benchmark.at(-1)!.time) !== dayOf(x.time) ||
    !["Referensi sesi lalu", "Akhir sesi I", "Akhir hari"].includes(
      sessionState(x.time, wib),
    );
  const all = Object.entries(market).map(([k, b]) => {
    const blocked = directory[k]?.board === "Pemantauan Khusus";
    const x = analyze(k, b, blocked ? "PPK" : "");
    if (!online || blocked) return x;
    if (stale(x.z))
      return {
        ...x,
        setup: "Tertunda",
        reason:
          "Periksa waktu data. Belum ada acuan untuk jendela analisis ini.",
        cancel: 0,
      };
    const hi = Math.max(...b.map((v) => v.high)),
      lo = Math.min(...b.map((v) => v.low));
    if (b.length < 21 || !x.vw || hi === lo)
      return {
        ...x,
        setup: "Data kurang",
        reason: "Rentang atau volume tidak cukup.",
        cancel: 0,
      };
    const pos = (x.p - lo) / (hi - lo);
    return {
      ...x,
      setup:
        pos >= 0.75 && x.p > x.vw
          ? "Zona atas"
          : pos <= 0.25 && x.p < x.vw
            ? "Zona bawah"
            : "Tengah",
      cancel: 0,
      reason:
        "Posisi harga terakhir " +
        fmt(pos * 100) +
        "% dari rentang sesi " +
        fmt(lo) +
        "–" +
        fmt(hi) +
        ". Periksa harga dan antrean di Stockbit sebelum mengambil keputusan.",
    };
  });
  const active = online ? ["Zona atas", "Zona bawah"] : triggers;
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
    chooseBoard("Semua papan");
    turn(0);
    query("");
    m(0);
  }
  const signals = all.filter((x) => active.includes(x.setup));
  const matches =
    page === 4
      ? all.filter((x) => fav.includes(x.code))
      : page === 1 || page === 2
        ? (page === 2 ? signals : all).filter(
            (x) =>
              (filter === "Semua" || x.setup === filter) &&
              x.r >= min &&
              (board === "Semua papan" || directory[x.code]?.board === board) &&
              (x.code + " " + (directory[x.code]?.name || ""))
                .toLowerCase()
                .includes(needle.toLowerCase()),
          )
        : all;
  if (page === 1 || page === 2)
    matches.sort((a, b) =>
      sort === "RVOL"
        ? b.r - a.r
        : sort === "Kode"
          ? a.code.localeCompare(b.code)
          : sort === "Perubahan"
            ? b.d - a.d
            : b.v - a.v,
    );
  const limit = 10,
    from = Math.min(
      offset,
      Math.floor(Math.max(0, matches.length - 1) / limit) * limit,
    );
  const rows =
    page === 1 || page === 2 ? matches.slice(from, from + limit) : matches;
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
          ? "Periksa tanggal data. Sesi acuan belum terkonfirmasi."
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
                  <span
                    className={
                      active.includes(x.setup) ? "setup detected" : "setup"
                    }
                  >
                    {x.setup}
                  </span>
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
                    <span
                      className={
                        active.includes(x.setup) ? "setup detected" : "setup"
                      }
                    >
                      {x.setup}
                    </span>
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  const indicator = trend(s.b);
  const selected = report?.code === s.code ? report : null;
  useEffect(() => {
    if (![3, 7, 8].includes(page) || local || (!online && feed)) return;
    const ctl = new AbortController();
    setProblem("");
    fetch("/api/research/" + s.code, { signal: ctl.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setReport)
      .catch(() => {
        if (!ctl.signal.aborted) setProblem("Data riset belum tersedia.");
      });
    return () => ctl.abort();
  }, [page, s.code, online, feed, revision]);
  const completed = (selected?.daily || []).filter(
    (x) =>
      x.time < Math.floor(wib / 86400) * 86400 ||
      (dayOf(x.time) === dayOf(wib) &&
        phase === "Setelah tutup" &&
        sessionState(s.z.time, wib) === "Akhir hari" &&
        online),
  ) as Bar[];
  const switcher = (
    <div className="tools">
      <select
        aria-label="Emiten"
        value={s.code}
        onChange={(e) => pick(e.target.value)}
      >
        {Object.keys(market)
          .sort()
          .map((k) => (
            <option key={k}>{k}</option>
          ))}
      </select>
      {[7, 8, 3].map((i) => (
        <button
          key={i}
          className={page === i ? "active" : ""}
          onClick={() => open(i, s.code)}
        >
          {i === 7 ? "Teknikal" : i === 8 ? "Fundamental" : "Workspace"}
        </button>
      ))}
    </div>
  );

  const stockbitLink = (
    <a
      className="broker"
      href={"https://stockbit.com/symbol/" + s.code.toLowerCase()}
      target="_blank"
      rel="noopener noreferrer"
    >
      Buka {s.code} di Stockbit <ExternalLink size={15} />
    </a>
  );
  const title = (
    <h1>
      <b>{s.code}</b>　{fmt(s.p)}　{delta(s.d)}
    </h1>
  );
  const pages = [
    "Dashboard",
    "Scanner",
    "Kandidat",
    "Workspace",
    "Watchlist",
    "Jurnal",
    "Backtest",
    "Teknikal",
    "Fundamental",
    "Pengaturan",
    "Riset Harian",
  ];
  const tick = s.p >= 5000 ? 25 : s.p >= 2000 ? 10 : 5;
  async function load(file: File) {
    try {
      const res = await fetch("/api/bars", { method: "POST", body: file }),
        data = await res.json();
      if (!res.ok) throw Error(data.detail);
      stop();
      fromDB("CSV", data);
      msg("");
    } catch (e) {
      msg(String(e));
    }
  }
  return (
    <>
      <header>
        <strong>
          <svg viewBox="0 0 40 48" width="39" height="44" aria-hidden="true">
            <path
              fill="currentColor"
              d="M36 5 15 19l17 8v7L9 48 0 43l22-13-17-8v-7L28 1z"
            />
          </svg>{" "}
          SahamLens
        </strong>
        <input
          ref={search}
          list="codes"
          aria-label="Cari saham" placeholder="Cari saham…                       Ctrl K"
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
        {online && !!benchmark.length && (
          <span className="marketIndex">IHSG <b>{fmt(benchmark.at(-1)!.close)}</b></span>
        )}
        <mark>
          <FlaskConical size={17} />
          {feed ? "YAHOO · ±10m" : sim ? "SIMULASI" : origin + " HISTORIS"}
        </mark>
        {feed && !online ? "Menunggu" : clock(s.z.time) + " WIB"}{" "}
        <button className="source" onClick={() => open(9)}>
          Sumber data
        </button>
      </header>
      <nav>
        {[
          House,
          Newspaper,
          Search,
          Activity,
          LayoutGrid,
          Star,
          BookOpen,
          ChartNoAxesCombined,
          Activity,
          BookOpen,
          Settings,
        ].map((Icon, pos) => {
          const i = pos === 0 ? 0 : pos === 1 ? 10 : pos - 1;
          return (
            <button
              key={i}
              className={page === i ? "active" : ""}
              onClick={() => open(i, s.code)}
            >
              <Icon size={20} />
              {i === 2 ? "Pusat Sinyal" : pages[i]}
              {i === 2 && signals.length > 0 && <b>{signals.length}</b>}
            </button>
          );
        })}
      </nav>
      <main>
        <div className="phase">
          <b>
            {phase} · {clock(wib)} WIB
          </b>
          <span>
            {phase === "Istirahat"
              ? "Tinjau sesi I untuk rencana sesi II"
              : phase === "Sebelum buka"
                ? "Susun watchlist dari sesi sebelumnya"
                : phase === "Setelah tutup" || phase === "Akhir pekan"
                  ? "Evaluasi sesi dan siapkan rencana berikutnya"
                  : "Harga tertunda · gunakan Stockbit untuk harga eksekusi"}
          </span>
          {feed && !full && (
            <button onClick={() => reload((v) => v + 1)}>Perbarui data</button>
          )}
        </div>
        {page !== 10 && (page === 1 || full) && !local && (
          <section className="bar">
            <b>Pasar IDX</b>
            {full ? (
              <>
                <progress max={total} value={cursor} />
                <span>
                  {cursor} / {total} diperiksa ·{" "}
                  {cursor - failures.length - Object.keys(daily).length}{" "}
                  intraday · {Object.keys(daily).length} arsip ·{" "}
                  {elapsed.toFixed(1)} dtk API
                </span>
                <details>
                  <summary>{failures.length} gagal</summary>
                  {failures.map((k) => (
                    <div key={k}>
                      {k} · {errors[k] || "Tidak tersedia"}
                    </div>
                  ))}
                </details>
                {cursor === total ? (
                  <button onClick={begin}>Pindai ulang</button>
                ) : (
                  <button
                    onClick={() => {
                      warn("");
                      run(!running);
                    }}
                  >
                    {running ? "Jeda" : "Lanjut"}
                  </button>
                )}
                <button
                  onClick={() => {
                    stop();
                    setMarket(sample);
                    open(1);
                  }}
                >
                  Keluar
                </button>
              </>
            ) : (
              <button className="active" onClick={begin}>
                Pindai semua emiten
              </button>
            )}
            <IssuerMaster />
            <HistoryPanel />
          </section>
        )}
        {issue && !feed && <p>{issue}</p>}
        {page !== 10 && feed && (
          <div className="notice">
            {issue ||
              (online
                ? "Yahoo Finance · Data tertunda"
                : "Mengambil data Yahoo…")}
            {online && (
              <>
                {" · "}
                {s.code} • {stamp(s.z)} WIB{" "}
                <em>
                  {sessionState(s.z.time, wib)}
                  {!benchmark.length ||
                  dayOf(benchmark.at(-1)!.time) !== dayOf(s.z.time)
                    ? " · Cek tanggal IHSG"
                    : ""}
                </em>
              </>
            )}
            {missing && " • Tidak tersedia: " + missing}
          </div>
        )}
        {(page === 1 || !online) && Object.keys(daily).length > 0 && (
          <details className="archive">
            <summary>
              {Object.keys(daily).length} harga referensi · tanpa candle 1m ·
              tidak masuk sinyal atau backtest
            </summary>
            <table>
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Harga</th>
                  <th>Tanggal WIB</th>
                  <th>Sumber</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(daily).map(([k, x]) => (
                  <tr key={k}>
                    <td>{k}</td>
                    <td>{fmt(x.price)}</td>
                    <td>
                      {new Date(x.time * 1000).toISOString().slice(0, 10)}
                    </td>
                    <td>
                      {x.reason.startsWith("Arsip") ? x.reason : "Harian"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
        {feed && !online && page !== 5 && page !== 9 ? (
          <section>
            <h2>
              {full && cursor === total
                ? "Tidak ada data tersedia"
                : "Menunggu candle IDX"}
            </h2>
            <button onClick={() => open(9)}>Pengaturan sumber data</button>
          </section>
        ) : (
          <>
            {" "}
            {page === 0 && (
              <>
                <h1>
                  Ringkasan Pasar{" "}
                  {online && (
                    <button className="goReport" onClick={() => open(10)}>
                      Riset Harian →
                    </button>
                  )}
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
                        ["Kandidat", signals.length],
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
                        <h2>
                          {full
                            ? "12 saham teraktif"
                            : "Perubahan saham pantauan"}
                        </h2>
                        <div className="tiles">
                          {[...all]
                            .sort((a, b) => b.v - a.v)
                            .slice(0, 12)
                            .map((x) => (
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
                      Kandidat kajian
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
                  <h1>{page === 1 ? "Scanner Saham" : "Pusat Sinyal"}</h1>
                  <div className="tools">
                    {["Semua", ...active].map((x) => (
                      <button
                        key={x}
                        className={filter === x ? "active" : ""}
                        onClick={() => {
                          filterBy(x);
                          turn(0);
                        }}
                      >
                        {x}
                      </button>
                    ))}
                    {page === 1 && (
                      <select
                        value={min}
                        onChange={(e) => {
                          m(+e.target.value);
                          turn(0);
                        }}
                      >
                        {[0, 1.5, 2, 3].map((x) => (
                          <option key={x} value={x}>
                            RVOL ≥ {fmt(x)}×
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="tools">
                    <input
                      placeholder="Cari kode atau emiten"
                      value={needle}
                      onChange={(e) => {
                        query(e.target.value);
                        turn(0);
                      }}
                    />
                    {full && (
                      <select
                        aria-label="Papan"
                        value={board}
                        onChange={(e) => {
                          chooseBoard(e.target.value);
                          turn(0);
                        }}
                      >
                        {[
                          "Semua papan",
                          ...new Set(
                            Object.values(directory).map((x) => x.board),
                          ),
                        ].map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    )}
                    <select
                      aria-label="Urutkan"
                      value={sort}
                      onChange={(e) => {
                        order(e.target.value);
                        turn(0);
                      }}
                    >
                      {["Nilai", "RVOL", "Perubahan", "Kode"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                    <span>{matches.length} hasil</span>
                  </div>
                  <section>
                    {list(rows, page === 2)}
                    {matches.length > limit && (
                      <div className="pager">
                        <button
                          disabled={!from}
                          onClick={() => turn(from - limit)}
                        >
                          ←
                        </button>
                        {from + 1}–{from + rows.length} dari {matches.length}
                        <button
                          disabled={from + limit >= matches.length}
                          onClick={() => turn(from + limit)}
                        >
                          →
                        </button>
                      </div>
                    )}
                  </section>
                </div>
                {page === 2 && !rows.length && online && (
                  <section className="sessionReview">
                    <h2>Validasi data sesi</h2>
                    <p>IHSG <b>{benchmark.length ? stamp(benchmark.at(-1)!) + " WIB" : "—"}</b></p>
                    <p>Data tertunda atau belum terkonfirmasi <b>{all.filter(x => stale(x.z)).length} / {all.length}</b></p>
                    <h2>Waktu candle terakhir</h2>
                    {all.slice(0, 6).map(x => <p key={x.code}>{x.code}<span>{stamp(x.z)} WIB</span></p>)}
                    <button className="primary" onClick={() => open(1)}>Periksa di Scanner →</button>
                  </section>
                )}
                {!!rows.length && (
                  <section>
                    {title}
                    {directory[s.code]?.name ||
                      names[codes.indexOf(s.code)]}{" "}
                    {directory[s.code]?.board}　{s.setup}
                    <div className="tools preview">
                      {[1, 5, 15].map((n) => (
                        <button
                          key={n}
                          className={n === preview ? "active" : ""}
                          onClick={() => changePreview(n)}
                        >
                          {n}m
                        </button>
                      ))}
                      <span>Grafik · WIB</span>
                    </div>
                    <Plot data={s.b} step={preview} />
                    {s.b.length >= 21 && (
                      <div className="indicator">
                        <span>
                          EMA 9 <b>{fmt(indicator.fast)}</b>
                        </span>
                        <span>
                          EMA 21 <b>{fmt(indicator.slow)}</b>
                        </span>
                        <span>
                          RSI 14 <b>{fmt(indicator.rsi)}</b>
                        </span>
                      </div>
                    )}
                    <h2>
                      Kondisi sesi　<small>{clock(s.z.time)} WIB</small>
                    </h2>
                    <div
                      className={
                        active.includes(s.setup) ? "reason" : "reason muted"
                      }
                    >
                      {s.reason}
                      {!!s.cancel && <p>Level batal ≤ {fmt(s.cancel)}</p>}
                    </div>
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
                    {stockbitLink}
                  </section>
                )}
              </div>
            )}
            {page === 3 && (
              <>
                <div className="workHead">{title}{switcher}{stockbitLink}</div>
                <section className="pair">
                  <div>
                    <b>Teknikal · 1m</b>
                    <p>
                      {s.setup} · VWAP {fmt(s.vw)} · RSI {fmt(indicator.rsi)}
                    </p>
                  </div>
                  <div>
                    <b>Fundamental · Yahoo</b>
                    {selected ? (
                      <Fundamentals data={selected} compact />
                    ) : (
                      problem || "Memuat laporan…"
                    )}
                  </div>
                </section>
                <div className="grid work">
                  <section className="rail">
                    <h2>Pantauan</h2>
                    <div>
                      {all.filter(x => fav.includes(x.code) || x.code === s.code)
                        .concat(all.filter(x => !fav.includes(x.code) && x.code !== s.code).slice(0, 10))
                        .map(x => (
                          <button key={x.code} aria-pressed={x.code === s.code} onClick={() => pick(x.code)}>
                            <span>{fav.includes(x.code) && <Star size={11} />} {x.code}</span>
                            {fmt(x.p)}{delta(x.d)}
                          </button>
                        ))}
                    </div>
                    <button onClick={() => open(1)}>Scanner →</button>
                  </section>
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
                            : origin) +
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
        {(page === 7 || page === 8) && (!feed || online) && (
          <>
            <h1>
              {page === 7 ? "Analisis Teknikal" : "Analisis Fundamental"}
              {" · "}
              <b>{s.code}</b>
            </h1>
            {switcher}
            {!selected ? (
              <p>
                {local
                  ? "Buka server lokal untuk data riset."
                  : problem || "Mengambil laporan…"}
              </p>
            ) : page === 8 ? (
              <Fundamentals data={selected} />
            ) : (
              <>
                <div className="grid">
                  <section>
                    <h2>Yahoo Finance · harga harian · 6 bulan</h2>
                    {completed.length ? (
                      <Plot data={completed} step={1440} />
                    ) : (
                      <p>Grafik harian belum tersedia.</p>
                    )}
                  </section>
                  <DailyBrief bars={completed} />
                </div>
                <section>
                  <h2>
                    Intraday · {stamp(s.z)} WIB ·{" "}
                    {sim ? "Simulasi" : online ? "Yahoo" : origin}
                  </h2>
                  <p>{s.reason}</p>
                  <Plot data={s.b} step={5} vwap />
                </section>
              </>
            )}
          </>
        )}
        {page === 6 && (!feed || online) && (
          <Lab
            key={feed + String(sim) + String(cursor) + origin}
            initial={s.code}
            market={history || market}
            running={running}
            blocked={
              new Set(
                Object.keys(directory).filter(
                  (k) => directory[k].board === "Pemantauan Khusus",
                ),
              )
            }
          />
        )}
        {page === 10 &&
          (local || !online || running ? (
            <section>
              <h2>Riset Harian</h2>
              {running
                ? "Jeda atau selesaikan pemindaian terlebih dahulu."
                : local
                  ? "Gunakan server lokal untuk menyusun laporan."
                  : issue ||
                    "Memerlukan data Yahoo. Muat saham melalui Sumber data."}
            </section>
          ) : (
            <Daily
              symbols={Object.keys(market)}
              activeList={
                full
                  ? [...all]
                      .filter(
                        (x) => directory[x.code]?.board !== "Pemantauan Khusus",
                      )
                      .sort((a, b) => b.v - a.v)
                      .map((x) => ({ code: x.code, date: dayOf(x.z.time) }))
                  : []
              }
              favorites={fav}
              open={open}
              toggle={(k) => {
                const next = fav.includes(k)
                  ? fav.filter((v) => v !== k)
                  : [...fav, k];
                f(next);
                store("lensFav", next);
              }}
            />
          ))}
        {page === 9 && (
          <section>
            <h1>Pengaturan · Data</h1>
            {!local && <Library load={fromDB} />}
            <h2>Yahoo Finance · Bursa Indonesia</h2>
            <p>
              Data Yahoo tertunda sekitar 10 menit. Tidak ada pemantauan
              real-time. IHSG disertakan otomatis.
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
                  Muat snapshot IDX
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
        {page !== 10 && (
          <footer>
            {sim
              ? "Data simulasi"
              : online
                ? "Yahoo Finance • estimasi dari candle 1 menit"
                : origin +
                  " • " +
                  new Date(s.z.time * 1000).toISOString().slice(0, 10)}{" "}
            · Perubahan sejak pembukaan data · Tanpa koneksi broker ·{" "}
            <a href="https://www.tradingview.com/">
              Lightweight Charts™ © TradingView, Inc.
            </a>
          </footer>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
