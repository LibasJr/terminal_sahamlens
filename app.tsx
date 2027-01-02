import { DailyRadar } from "./AdminJournal";
import { Macro } from "./Macro";
import { SessionPlanner } from "./SessionPlanner";
import { AdminMonitoring } from "./AdminMonitoring";
import {DemoTrade,type Levels} from "./DemoTrade"
import {aggregate,frames,validSeries,cleanMarket} from "./frames"
import {riskLevels} from "./rating"
import {floorTick,sizeOrder} from "./limit"
import Daily from "./Daily";
import ArchivePanel from "./ArchivePanel";
import HistoryPanel from "./HistoryPanel";
import IssuerMaster from "./IssuerMaster";
import {Evaluation} from "./EvaluationPanel"
import { Newspaper, ChartColumn, Wallet, Gauge, Radar, Globe } from "lucide-react";
import { useState as state, useRef, useEffect } from "react";
import "./connectivity";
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

import { phaseAt, sessionState, analyze, triggers, trend } from "./engine";
const clock = (t: number) => new Date(t * 1000).toISOString().slice(11, 16);
function Plot({
  data:source,code,levels,dailyBars,onFrame,
  area:defaultArea = false,
  step:initial = 1,
  vwap = false,
}: {
  data: Bar[];code?:string;levels?:Levels;dailyBars?:Bar[];onFrame?:(n:number)=>void;
  area?: boolean;
  step?: number;
  vwap?: boolean;
}) {
  const [localFrame,interval]=state(initial)
  const step=onFrame?initial:localFrame
  const [archive,load]=state<{code:string;bars:Bar[]}|null>(null)
  const [lines,change]=state<string[]>(["EMA 9","EMA 21","S/R",...(vwap?["VWAP"]:[])])
  const historical=step>=1440&&!!code&&!dailyBars
  useEffect(()=>{
   if(!historical||!code)return
   const ctl=new AbortController()
   load(null)
   fetch("/api/history/"+encodeURIComponent(code),{signal:ctl.signal}).then(r=>r.ok?r.json():[]).then(bars=>{if(!ctl.signal.aborted)load({code,bars:validSeries(bars)?bars as Bar[]:[]})}).catch(()=>{if(!ctl.signal.aborted)load({code,bars:[]})})
   return ()=>ctl.abort()
  },[historical,code])
  const data=dailyBars&&step>=1440?dailyBars:historical?(archive?.code===code?archive!.bars:[]):source
  const showVW=step<1440&&lines.includes("VWAP")
  const [area,setArea]=state(()=>{const saved=localStorage.getItem("chart16");return saved===null?defaultArea:saved==="area"});
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if(!data.length)return
    const chart = createChart(ref.current!, {
      autoSize: true,
      handleScroll: { vertTouchDrag: false, horzTouchDrag: true },
      layout: { background: { color: "#111923" }, textColor: "#a8bacd" },
      grid: {
        vertLines: { color: "#203043" },
        horzLines: { color: "#203043" },
      },
      timeScale: { timeVisible: step < 1440, secondsVisible: false },
      localization: { locale: "id-ID" },
    });
    const bars=aggregate(data,step)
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
    }
    if(!area||showVW){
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
      if (showVW) {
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
    const values=bars.map((b,i)=>{
      const seq=bars.slice(0,i+1)
      const {fast,slow,rsi}=trend(seq)
      return {time:b.time,"EMA 9":fast,"EMA 21":slow,"RSI 14":i>=14?rsi:null,"Stop ATR":riskLevels(seq)?.stop??null}
    })
    for(const [name,color] of [["EMA 9","#54caff"],["EMA 21","#c593ff"],["Stop ATR","#ff737a"],["RSI 14","#63dfbc"]] as const){
      if(!lines.includes(name))continue
      const points=values.flatMap(v=>v[name]===null?[]:[{time:v.time,value:v[name]}])
      if(!points.length)continue
      const line=chart.addSeries(LineSeries,{color,lineWidth:1,priceLineVisible:false,lastValueVisible:false,title:name},name==="RSI 14"?1:0)
      line.setData(points)
      if(name==="RSI 14"){
        chart.panes()[1].setHeight(85)
        for(const price of [30,70])line.createPriceLine({price,color:"#627489",lineWidth:1,lineStyle:2,axisLabelVisible:true})
      }
    }
    const overlay=chart.addSeries(LineSeries,{visible:true,lineVisible:false,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false,priceFormat:{type:"price",precision:2,minMove:.01}})
    const guides:[string,number|undefined,string][]=[["Entry",levels?.entry,"#60cfff"],["SL",levels?.sl,"#ff617b"],["TP",levels?.tp,"#27e6a5"]]
    if(lines.includes("S/R")&&bars.length>=21){
      const prior=bars.slice(-21,-1)
      guides.push(["Support",Math.min(...prior.map(x=>x.low)),"#54c7ba"],["Resistance",Math.max(...prior.map(x=>x.high)),"#f7b85a"])
    }
    const prices=guides.flatMap(([,p])=>p&&Number.isFinite(p)&&p>0?[p]:[])
    overlay.setData(bars.map(x=>({time:x.time,value:x.close})))
    if(prices.length)overlay.applyOptions({autoscaleInfoProvider:(base:()=>import("lightweight-charts").AutoscaleInfo|null)=>{
      const info=base()
      if(!info?.priceRange)return info
      return {...info,priceRange:{minValue:Math.min(...prices,info.priceRange.minValue),maxValue:Math.max(...prices,info.priceRange.maxValue)}}
    }})
    for(const [title,price,color] of guides)if(price&&price>0&&Number.isFinite(price))overlay.createPriceLine({title,price,color,lineWidth:1,lineStyle:2,axisLabelVisible:true})
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [data, area, step, lines,showVW,levels?.entry,levels?.sl,levels?.tp]);
  return <><div className="switch16 frame17" role="group" aria-label="Timeframe">
    {frames.filter(([n])=>(code&&initial<1440)||dailyBars||n>=1440).map(([n,label])=><button key={n} aria-pressed={step===n} onClick={()=>onFrame?onFrame(n):interval(n)}>{label}</button>)}
  </div><div className="switch16 frame17" role="group" aria-label="Jenis grafik">
    {["EMA 9","EMA 21","RSI 14","Stop ATR",...(step<1440?["VWAP"]:[]),"S/R"].map((name,i)=><button key={name} style={lines.includes(name)?{color:["#54caff","#c593ff","#63dfbc","#ff737a","#ffc735"][i]}:{}} aria-pressed={lines.includes(name)} onClick={()=>change(lines.includes(name)?lines.filter(x=>x!==name):[...lines,name])}>{name}</button>)}
    {["Area","Candlestick"].map((label,i)=><button key={label} aria-pressed={area===(i===0)} onClick={()=>{setArea(i===0);localStorage.setItem("chart16",i===0?"area":"candle")}}>{label}</button>)}
  </div>
  {dailyBars&&<small>{step>=1440?(data.length?"Harian Yahoo · "+dayOf(data.at(-1)!.time):"Data harian belum tersedia"):"Intraday · WIB"}</small>}
  {historical&&<small>{archive?.code!==code?"Memuat arsip…":data.length?"SQLite · "+dayOf(data.at(-1)!.time)+" · periode terakhir bisa parsial":"Riwayat kosong. Sinkronkan arsip di Scanner."}</small>}
  {data.length>0&&aggregate(data,step).length<15&&(lines.includes("RSI 14")||lines.includes("Stop ATR"))&&<small>RSI dan stop ATR perlu 15 candle.</small>}
  {lines.includes("S/R")&&data.length>0&&<small>{aggregate(data,step).length>=21?"S/R · ekstrem 20 candle sebelumnya":"S/R perlu 21 candle"}</small>}
  {lines.includes("Stop ATR")&&<small>Tutup − 2 × ATR(14) · level indikatif per candle</small>}
  <div className="plot" hidden={!data.length} ref={ref} /></>;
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
  p, daily,markers,
  save,
}: {
  code: string;
  p: number;daily:Bar[];markers:(v:Levels&{code:string})=>void;
  save: (s: string) => void;
}) {
  const atr=riskLevels(daily)?.atr
  const limit=atr?floorTick(daily.at(-1)!.close-.5*atr):0
  const stop=atr?floorTick(limit-atr):0
  const [inputs,set]=state([String(p),"","","","",""])
  const [a, b, t, m, r, c] = inputs.map(Number),
    lots = Math.floor(Math.min(m / (a + c), r / (a - b + c)) / 100);
  useEffect(()=>markers({code,entry:a,sl:b,tp:t}),[code,a,b,t,markers])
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
      {stop>0&&<details><summary>Simulasi limit · ATR harian</summary>
      <p>{dayOf(daily.at(-1)!.time)} · ATR 14 {fmt(atr!)} · Limit {fmt(limit)} · Stop awal {fmt(stop)}</p>
      <p>Limit −0,5 ATR dari tutup. Stop 1 ATR. Maksimum 20% modal dan risiko 0,5% termasuk biaya simulasi.</p>
      <b>{m>0?sizeOrder(m,.5,limit,stop)+" lot":"Isi modal di bawah"}</b></details>}
      <small>Rencana manual · isi stop dan target sendiri</small>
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
import { DailyBrief, Fundamentals, dayOf, type Report } from "./Research.tsx";
import { Library } from "./Library";
function App() {
  const local = location.protocol === "file:";
  const localAdmin = !local &&
    ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
  useEffect(() => {
    if (location.protocol === "file:") return;
    const controller = new AbortController();
    const reportPresence = () => {
      if (document.visibilityState !== "visible") return;
      void fetch("/api/virtual/presence", {
        headers: { "X-SahamLens": "virtual" }, cache: "no-store", signal: controller.signal,
      }).catch(() => {});
    };
    reportPresence();
    const timer = window.setInterval(reportPresence, 60_000);
    document.addEventListener("visibilitychange", reportPresence);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", reportPresence);
    };
  }, []);
  const [guides,markers]=state<Levels&{code:string}>({code:""})
  const [history, records] = state<Market | null>(null),
    [origin, source] = state("CSV");
  const [timeframe,setTimeframe]=state(1440)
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
  const [market, setMarket] = state<Market>({}),
    [showMenu, menu] = state(false),
    [page, go] = state(
      location.search === "?macro=1" && !local ? 15
        : location.search === "?radar=1" ? 14 : location.search === "?admin=1" && localAdmin
        ? 13
        : location.search === "?virtual=1"
          ? 12
          : location.search === "?evaluasi=1"
            ? 11
            : location.search === "?report=1"
        ? 10
        : location.search === "?scanner=1"
          ? 1
          : 0,
    ),
    [code, pick] = state("BBCA"),
    [fav, f] = state(() => read("lensFav")),
    [plans, save] = state(() => read("lensPlansReal")),
    [filter, filterBy] = state("Semua"),
    [min, m] = state(0),
    [error, msg] = state("");

  const [feed, start] = state(
      location.protocol !== "file:" &&
        !import.meta.env.DEV

        ? codes.join(",")
        : "",
    ),
    [draft, type] = state(codes.join(",")),
    [online, connected] = state(false),
    [issue, warn] = state(""),
    [benchmark, bench] = state<Bar[]>([]),
    [now, tickTime] = state(Date.now() / 1000),
    [missing, missingSet] = state("");

  const [directory, setDirectory] = state<
    Record<string, { name: string; board: string }>
  >({});
  const [running, run] = state(false),
    [cursor, move] = state(0),
    [failures, fail] = state<string[]>([]),
    [needle, query] = state(""),
    [sort, order] = state("Nilai"),
    [offset, turn] = state(0);
  const [board, chooseBoard] = state("Semua papan");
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
    setMarket({});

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
        cleanMarket(data)
        archive(data.daily || {});
        setErrors(data.errors || {});
        if (!Object.keys(data.stocks).length) {
          setMarket({}); bench([]); connected(false);
          throw Error("Data intraday tidak tersedia");
        }
        setMarket(data.stocks);
        bench(data.index);
        connected(true);
        warn("");
        tickTime(Date.now() / 1000);
        missingSet(Object.keys(data.errors).join(", "));
      } catch (e) {
        if (!controller.signal.aborted) { setMarket({}); bench([]); connected(false); archive({}); warn("Koneksi pasar gagal. "+String(e)); }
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
        cleanMarket(data)
        archive((old) => ({ ...old, ...data.daily }));
        setErrors((old) => ({ ...old, ...data.errors }));
        seconds((t) => t + (performance.now() - started) / 1000);
        if (res.ok && Object.keys(data.stocks).length) {
          setMarket((old) => ({
            ...(!pos ? {} : old),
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
    stop();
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
    const high=pos>=.75&&x.p>x.vw, low=pos<=.25&&x.p<x.vw
    const setup=high?"Harga sedang tinggi":low?"Harga sedang rendah":"Netral"
    const reason="Pada "+dayOf(x.z.time)+", harga "+k+" bergerak dari Rp"+fmt(lo)+" sampai Rp"+fmt(hi)+". Harga terakhir Rp"+fmt(x.p)+
      (high?", dekat harga tertinggi hari itu.":low?", dekat harga terendah hari itu.":". Belum masuk kelompok tinggi atau rendah.")
    return {
      ...x,setup,reason,cancel:0,
    };
  });
  const active = online ? ["Harga sedang tinggi", "Harga sedang rendah"] : triggers;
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
    menu(false);
    go(i);
    pick(k);
    filterBy("Semua");
    chooseBoard("Semua papan");
    turn(0);
    query("");
    m(0);
  }
  const rangeLegend=online&&<details className="legend18"><summary>Apa arti tinggi, rendah, dan netral?</summary>
    <div>Bandingkan harga terakhir dengan harga saham yang sama pada hari yang tertera.</div>
    <div><b>Harga sedang tinggi</b> · Mendekati harga tertinggi hari itu dan di atas rata-rata.</div>
    <div><b>Harga sedang rendah</b> · Mendekati harga terendah hari itu dan di bawah rata-rata.</div>
    <div><b>Netral</b> · Belum memenuhi kedua syarat di atas.</div>
    <div>Ini hanya menunjukkan posisi harga. Harga tinggi belum tentu akan turun. Harga rendah belum tentu akan naik.</div></details>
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
      <div className="quoteScroll" role="region" aria-label="Tabel saham" tabIndex={0}>
      <small>Geser tabel untuk melihat kolom lainnya →</small>
      <table>
        <thead>
          <tr>
            {(signal
              ? ["Waktu", "Kode", online?"Harga hari itu":"Setup", "Harga", "Perubahan"]
              : [
                  "Kode",
                  "Harga",
                  "%",
                  "RVOL",
                  "Nilai (Rp)",
                  "Intraday",
                  online?"Harga hari itu":"Setup",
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
                    title={x.reason} className={
                      x.setup==="Harga sedang rendah"?"setup low18":active.includes(x.setup) ? "setup detected" : "setup"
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
                      title={x.reason} className={
                        x.setup==="Harga sedang rendah"?"setup low18":active.includes(x.setup) ? "setup detected" : "setup"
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
      </table></div>
    );
  }
  const indicator = s ? trend(s.b) : null;
  const selected = report?.code === s?.code ? report : null;
  useEffect(() => {
    if (!s || ![3, 7, 8].includes(page) || local || (!online && feed)) return;
    const ctl = new AbortController();
    setProblem("");setReport(null);
    fetch("/api/research/" + s.code, { signal: ctl.signal, cache:"no-store" })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((r:Report)=>{
        if(ctl.signal.aborted)return
        if(r.code!==s.code)throw Error()
        setReport({...r,daily:validSeries(r.daily)?r.daily:[]})
      })
      .catch(() => {
        if (!ctl.signal.aborted) setProblem("Data riset belum tersedia.");
      });
    return () => ctl.abort();
  }, [page, s?.code, online, feed, revision]);
  const completed = (selected?.daily || []).filter(
    (x) =>
      x.time < Math.floor(wib / 86400) * 86400 ||
      (dayOf(x.time) === dayOf(wib) &&
        phase === "Setelah tutup" &&
        sessionState(s.z.time, wib) === "Akhir hari" &&
        online),
  ) as Bar[];
  const intraday=timeframe<1440
  const sourceBars=intraday?(online?s?.b??[]:[]):completed
  const candles=page===7?aggregate(sourceBars,timeframe):[]
  const candle=candles.at(-1)
  const lastSource=sourceBars.at(-1)
  const frameLabel=frames.find(([n])=>n===timeframe)?.[1]
  const switcher = s && (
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

  const stockbitLink = s && (
    <a
      className="broker"
      href={"https://stockbit.com/symbol/" + s.code.toLowerCase()}
      target="_blank"
      rel="noopener noreferrer"
    >
      Buka {s.code} di Stockbit <ExternalLink size={15} />
    </a>
  );
  const title = s && (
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
    "Riset Harian","Evaluasi","Demo Trade",
  ];

  async function load(file: File) {
    try {
      const res = await fetch("/api/bars", { method: "POST", headers: { "X-SahamLens": "import" }, body: file }),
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
          {feed ? "YAHOO · ±10m" : !s ? "TANPA DATA" : origin + " HISTORIS"}
        </mark>
        {!s ? "—" : clock(s.z.time) + " WIB"}{" "}
        <button className="source" onClick={() => open(9)}>
          Sumber data
        </button>
      </header>
      <div className="phoneActions" role="group" aria-label="Akses cepat">
        <button onClick={() => {open(0); window.scrollTo(0,0)}}>Dashboard</button>
        <button onClick={() => {menu(false); search.current?.focus()}}>Cari</button>
        <button onClick={() => {open(12); window.scrollTo(0,0)}}>Demo Trade</button>
        <button aria-expanded={showMenu} aria-controls="sections" onClick={() => menu(!showMenu)}>{showMenu ? "Tutup" : "Menu"}</button>
      </div>
      <nav id="sections" className={showMenu ? "expanded" : ""}>
        {[
          House,
          Newspaper,ChartColumn,
          Search,
          Activity,
          LayoutGrid,Wallet,
          Star,
          BookOpen,
          ChartNoAxesCombined,
          Activity,
          BookOpen,
          Settings,
        ].map((Icon, pos) => {
          const i = pos === 0 ? 0 : pos === 1 ? 10 : pos===2?11:pos===6?12:pos>6?pos-3:pos-2;
          return (
            <button
              key={i}
              className={page === i ? "active" : ""}
              onClick={() => open(i, s?.code)}
            >
              <Icon size={20} />
              {i === 2 ? "Pusat Sinyal" : pages[i]}
              {i === 2 && signals.length > 0 && <b>{signals.length}</b>}
            </button>
          );
        })}
        {!local && <button className={page === 14 ? "active" : ""} onClick={() => open(14)}>
          <Radar size={20} /> Radar Harian
        </button>}
        {!local && <button className={page === 15 ? "active" : ""} onClick={() => open(15)}>
          <Globe size={20} /> Makro
        </button>}
        {localAdmin && <button className={page === 13 ? "admin-nav active" : "admin-nav"} onClick={() => open(13)}>
          <Gauge size={20} /> Admin &amp; Monitoring
        </button>}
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
        {page !== 14 && page !== 13 && page !== 12 && page !== 11 && page !== 10 && (page === 1 || full) && !local && (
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
            <ArchivePanel />
          </section>
        )}
        {issue && !feed && <p>{issue}</p>}
        {page !== 14 && page !== 13 && page !== 12 && page !== 11 && page !== 10 && feed && (
          <div className="notice">
            {issue ||
              (online
                ? "Yahoo Finance · Data tertunda"
                : "Mengambil data Yahoo…")}
            {online && (
              <>
                {" · "}
                {s.code} • {page===7&&!intraday?(lastSource?"Harian sampai "+dayOf(lastSource.time):"Belum ada data harian"):stamp(s.z)+" WIB"}{" "}
                <em>
                  {page===7&&!intraday?"":sessionState(s.z.time, wib)}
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
        {!s && page !==14 && page !==13 && page !==12 && page !==11 && page !== 5 && page !== 9 ? (
          <section>
            <h2>
              {!feed || issue || (full && cursor === total)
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

                        : "Data impor"}
                  </small>
                </h1>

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
                        {benchmark.length > 0 && <Plot data={benchmark} code="IHSG" area />}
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
                {rangeLegend}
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
                  <h1>{page === 1 ? "Scanner Saham" : "Pusat Sinyal"}</h1>{rangeLegend}
                  <div className="tools">
                    {["Semua", ...active,...(online&&page===1?["Netral"]:[])].map((x) => (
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
                    <Plot data={s.b} code={s.code} step={5} />
                    {s.b.length >= 21 && (
                      <div className="indicator">
                        <span>
                          EMA 9 <b>{fmt(indicator!.fast)}</b>
                        </span>
                        <span>
                          EMA 21 <b>{fmt(indicator!.slow)}</b>
                        </span>
                        <span>
                          RSI 14 <b>{fmt(indicator!.rsi)}</b>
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
                      {s.setup} · VWAP {fmt(s.vw)} · RSI {fmt(indicator!.rsi)}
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
                    <Plot data={s.b} code={s.code} levels={guides.code===s.code?guides:undefined} vwap />
                  </section>
                  <Planner
                    key={(online ? "market" : "csv") + s.code}
                    code={s.code}
                    p={s.p} daily={completed} markers={markers}
                    save={(line) => {
                      const a = [
                        (online
                          ? "Yahoo " + stamp(s.z)

                            : origin) +
                          " · " +
                          line,
                        ...plans,
                      ];
                      save(a);
                      store("lensPlansReal", a);
                      go(5);
                    }}
                  />
                </div>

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
            {page===7&&!online?<p>Analisis Teknikal membutuhkan data Yahoo. Data impor tidak digunakan. Buka Pengaturan untuk menghubungkan Yahoo.</p>:!selected ? (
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
                    <h2>Harga {s.code} · Yahoo Finance</h2>
                    <Plot data={s.b} dailyBars={completed} step={timeframe} onFrame={setTimeframe} vwap />
                  </section>
                  <DailyBrief bars={candles} frame={frameLabel} />
                </div>
                <section className="quote19">
                  {candle&&lastSource?<><h2>{s.code} · {frameLabel} · {intraday?"Candle terakhir":"Periode terakhir"}</h2>
                  <p>Yahoo Finance · {s.code}.JK · {intraday?"Data 1 menit sampai "+stamp(lastSource)+" WIB":"Data harian sampai "+dayOf(lastSource.time)}{dayOf(lastSource.time)<dayOf(wib)?" · Riwayat sesi sebelumnya":""}</p>
                  <div className="session19">
                  {[
                    ["Harga buka",fmt(candle.open)],
                    ["Terakhir",fmt(candle.close)],
                    ["Terendah",fmt(candle.low)],
                    ["Tertinggi",fmt(candle.high)],
                    ["Volume (lembar)",fmt(candle.volume)],
                    ["Volume (lot)",fmt(candle.volume/100)],
                  ].map(([label,value])=><div key={label}>{label}<b>{value}</b></div>)}
                  </div>
                  <small>{intraday?"Harga dan volume hanya untuk candle terakhir, bukan total satu hari. Data menit Yahoo bisa berbeda dari laporan harian.":timeframe===1440?"Harga dan volume mengikuti candle harian Yahoo yang sudah selesai.":"Dihitung dari candle harian yang tersedia. Periode terakhir bisa belum lengkap."}</small>
                  <a href={"https://finance.yahoo.com/quote/"+s.code+".JK/history/"} target="_blank" rel="noreferrer">Cek riwayat {s.code} di Yahoo ↗</a></>:<p>Data {frameLabel} belum tersedia untuk {s.code}. Pilih rentang lain atau perbarui data.</p>}
                </section>
              </>
            )}
          </>
        )}
        {page === 6 && (!feed || online) && (
          <Lab
            key={feed + String(online) + String(cursor) + origin}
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
        {page === 13 && localAdmin && <AdminMonitoring open={open} />}
        {page === 14 && !local && <DailyRadar open={open} />}
        {page === 15 && !local && <Macro />}
        {page===12&&<DemoTrade chart={(code,levels)=><Plot data={[]} code={code} step={1440} levels={levels} />} />}
        {page===11&&<Evaluation/>}
        {page === 10 && !local && <SessionPlanner />}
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
              <br />Waktu: YYYY-MM-DD HH:mm WIB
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

          </section>
        )}
        {s && page !== 14 && page !== 13 && page !== 12 && page !== 11 && page !== 10 && (
          <footer>
            {online

                ? (page===7&&!intraday?"Yahoo Finance • candle harian":"Yahoo Finance • estimasi dari candle 1 menit")
                : origin +
                  " • " +
                  new Date(s.z.time * 1000).toISOString().slice(0, 10)}{" "}
            {page!==7&&"· Perubahan sejak pembukaan data "}· Tanpa koneksi broker ·{" "}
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
