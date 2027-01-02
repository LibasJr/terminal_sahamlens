import { useState, useRef, useEffect } from "react";
import { Download, RefreshCw, Star, Printer } from "lucide-react";
import { rank, reference, score, pct, type Base, type Rating } from "./rating";
import { simulate, type evaluate } from "./ranking";
import { entryStatus } from "./rating";
import type { Input } from "./rating";
import { context, peers } from "./context";
import {shortlist} from "./evaluation"
type Snapshot = {
  session?:ReturnType<typeof shortlist>;
  experiment?: ReturnType<typeof simulate>["experiment"];
  research?: ReturnType<typeof context>;
  evaluation?: ReturnType<typeof evaluate>;
  unknownBoards?: number;
  base: Base;
  rows: Rating[];
  miss: string[];
  size: number;
  at: string;
  scope: string;
};
type Props = {
  symbols: string[];
  activeList: { code: string; date: string }[];
  favorites: string[];
  toggle: (code: string) => void;
  open: (page: number, code: string) => void;
};
const fmt = (x: number) =>
  x.toLocaleString("id-ID", { maximumFractionDigits: 2 });
function Evidence({data}: {data: Snapshot}) {
  const exp = data.experiment;
  if (!exp) return null;
  const wf = exp.forward;
  const multiple = (n: number | null) => n === null ? "—" : fmt(n)+"×";
  const ret = (n: number | null) => n === null ? "—" : pct(n);
  return <div className="evidence">
    <section>
      <h2>Skor gabungan · untuk riset fundamental</h2>
      <div className="eScroll"><table><thead><tr>{["Kode","Sektor · pembanding","vs IHSG","vs sektor","Jarak EMA21","Smart Entry","PER / median","PBV / median"].map(s=><th key={s}>{s}</th>)}</tr></thead>
      <tbody>{data.rows.slice(0,5).map(r=>{
        const p=peers(r,data.rows), status=entryStatus(r.stretch);
        return <tr key={r.code}><td><b>{r.code}</b></td><td>{p.sector || "—"} · {p.count}</td>
          <td>{fmt(r.vs)}</td><td>{p.relative===null?"—":fmt(p.relative)}</td>
          <td>{r.stretch===null?"—":fmt(r.stretch)+" ATR"}</td><td className={status==="Jangan kejar"?"loss":""}>{status}</td>
          <td>{multiple(r.valuation?.per ?? null)} / {multiple(p.per)}</td><td>{multiple(r.valuation?.pbv ?? null)} / {multiple(p.pbv)}</td></tr>;
      })}</tbody></table></div>
      <p>Selisih 5 sesi dalam poin persen. Sektor memakai saham lain dalam laporan; median hanya untuk akhir tahun buku sama. Rentang pantau: EMA21 sampai EMA21 + 1,5 ATR14. Bukan sinyal beli.</p>
    </section>
    {wf && <section>
      <h2>Walk-forward · Top 5 likuid <small>{wf.folds.length} putaran</small></h2>
      <p>8 grup latih → maksimal 3 grup uji berikutnya. Tiap grup memakai 5 sesi terpisah. Pilih jarak ATR dari minimal 6 grup latih valid; skor teknikal, bukan gabungan.</p>
      <div className="eScroll"><table><thead><tr>{["Strategi","Grup aktif","Menang","Ekspektasi","Profit factor","Drawdown maks.","Neto majemuk"].map(s=><th key={s}>{s}</th>)}</tr></thead>
      <tbody>{wf.results.map(x=><tr key={x.label}><td>{x.label}</td><td>{x.count}</td><td>{ret(x.win)}</td><td>{ret(x.expectancy)}</td>
        <td>{x.factor===null?"—":fmt(x.factor)}</td><td>{ret(x.drawdown)}</td><td className={x.total===null?"":x.total>0?"gain":"loss"}>{ret(x.total)}</td></tr>)}</tbody></table></div>
      <p>{wf.folds.map(f=>`${f.start} · ${f.rule} (${f.used} uji)`).join("  /  ") || "Riwayat belum cukup untuk pengujian."}</p>
      <p>Grup uji dilewati: latih kurang {wf.untrained} · kandidat kurang {wf.filtered} · harga hilang {wf.missing}. Kas karena IHSG: {wf.idle}. {wf.results[0].count < 30 && "Sampel kecil — hasil eksploratif."}</p>
      <p>Estimasi transaksi ≥ Rp1 miliar/hari selama 20 sesi (rata-rata). Beli buka H+1, stop/target 1/2 atau 2/4 × ATR14 dari harga buka, maksimal tutup H+5. Biaya 0,15% / 0,25% + slippage 0,1% per sisi.</p>
      <p>IHSG: bullish 100%, sideways 50%, bearish kas. Statistik per grup aktif, drawdown pada akhir grup. Daftar saat ini, bukan historis. Tanpa dividen. Jika dua batas tersentuh bersamaan, stop didahulukan setelah cek gap.</p>
    </section>}
    <section>
      <h2>Strategy Lab · Top 5 teknikal <small>Uji terpisah mulai {exp.start ?? "—"}</small></h2>
      <div className="eScroll"><table><thead><tr>{["Keluar","Pilihan latih","N latih","Neto latih","N uji","Dasar uji","Neto uji","Selisih (pp)","Grup hilang"].map(s=><th key={s}>{s}</th>)}</tr></thead>
      <tbody>{exp.lab.map(x=><tr key={x.h}><td>H+{x.h}</td><td>{x.rule ?? "Belum cukup data"}</td>
        <td>{x.trained}</td><td>{ret(x.training)}</td><td>{x.tested}</td><td>{ret(x.baseline)}</td>
        <td className={x.net===null?"":x.net>0?"gain":"loss"}>{ret(x.net)}</td>
        <td>{x.net===null || x.baseline===null ? "—" : fmt(x.net-x.baseline)}</td><td>{x.skipped}</td></tr>)}</tbody></table></div>
      <p>70% awal untuk memilih aturan per horizon, sisanya untuk uji. Dasar, bonus 20 poin untuk rentang Smart Entry, bonus 20 untuk mengungguli IHSG, atau keduanya. Minimal 20 grup latih dan lebih dari 5 kode.</p>
      <p>Rata-rata neto per grup, bukan hasil majemuk. Beli buka H+1, jual tutup H+n. Biaya 0,15% / 0,25%, tanpa slippage atau stop. Daftar sekarang, bukan konstituen historis. Bukan validasi skor gabungan.</p>
    </section>
  </div>;
}
function chart(r: Rating) {
  const a = r.trail,
    lo = Math.min(...a),
    hi = Math.max(...a);
  return (
    <svg width="84" height="30" viewBox="0 0 84 30">
      <polyline
        fill="none"
        stroke={r.price >= a[0] ? "#26de92" : "#ff6778"}
        strokeWidth="2"
        points={a
          .map((v, i) =>
            [2 + i * 4, 27 - (24 * (v - lo)) / (hi - lo || 1)].join(","),
          )
          .join(" ")}
      />
    </svg>
  );
}
function exportRows(s: Snapshot) {
  const lines = [
    [
      "Tanggal IHSG",
      "Kode",
      "Tutup",
      "Teknikal",
      "Fundamental",
      "Skor 65-35",
      "High 20",
      "Low 20",
      "RVOL",
      "ROE %",
      "YoY %",
      "Akhir FY",
      "Catatan",
    ],
    ...s.rows.map((r) => [
      s.base.date,
      r.code,
      r.price,
      r.tech,
      r.fund,
      r.total,
      r.high,
      r.low,
      r.ratio.toFixed(2),
      r.roe.toFixed(2),
      r.growth?.toFixed(2) ?? "",
      r.year,
      "",
    ]),
    ...s.miss.map((x) => [
      s.base.date,
      x.slice(0, 4),
      ...Array(10).fill(""),
      x.slice(7),
    ]),
  ];
  const url = URL.createObjectURL(
    new Blob(["\ufeff" + lines.map((row) => row.join(",")).join("\r\n")], {
      type: "text/csv",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "SahamLens-" + s.base.date + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const storageKey = "lens-report-v08";
function load(): Snapshot | null {
  try {
    return JSON.parse(localStorage.getItem(storageKey) || "null");
  } catch {
    return null;
  }
}
export default function Daily({
  activeList,
  symbols,
  favorites,
  toggle,
  open,
}: Props) {
  const [archive, saveArchive] = useState<Snapshot[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey + "-history") || "[]");
    } catch {
      return [];
    }
  });
  const [data, set] = useState<Snapshot | null>(load),
    [busy, progress] = useState(""),
    [error, msg] = useState(""),
    [focus, pick] = useState(""),
    [scope, select] = useState(
      activeList.length ? "30 teraktif" : "Saham dimuat",
    ),
    [order, sort] = useState("Gabungan"),
    [query, type] = useState("");
  const ctl = useRef<AbortController | null>(null);
  useEffect(() => () => ctl.current?.abort(), []);
  async function run() {
    let keys = scope === "Watchlist" ? favorites : symbols;
    if (!keys.length) {
      msg("Daftar kosong. Tambahkan saham ke watchlist terlebih dahulu.");
      return;
    }
    const control = new AbortController();
    ctl.current = control;
    const signal = control.signal;
    const get = async (code: string) => {
      const res = await fetch("/api/research/" + code, { signal });
      if (res.status === 429)
        throw Error("Batas Yahoo tercapai. Tunggu sebelum mencoba lagi.");
      if (!res.ok) throw Error("Data tidak tersedia");
      return res.json();
    };
    progress("Memeriksa IHSG");
    msg("");
    try {
      const index = (await get("IHSG")).daily;
      const inputs: Input[] = [];
      const base = reference(
        index,
        Date.now() / 1000 + 25200,
      );
      if (scope === "30 teraktif") {
        keys = activeList
          .filter((x) => x.date === base.date)
          .slice(0, 30)
          .map((x) => x.code);
        if (!keys.length)
          throw Error(
            "Tanggal Scanner berbeda dari sesi IHSG terakhir yang selesai. Pilih Saham dimuat untuk memakai harga harian.",
          );
      }
      const boards: Record<string, { board: string }> = await fetch(
        "/api/universe",
        { signal },
      )
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({}));
      const rows: Rating[] = [],
        miss: string[] = [];
      for (let i = 0; i < keys.length; i += 3) {
        const chunk = keys.slice(i, i + 3);
        progress(
          "Menilai " + Math.min(keys.length, i + 3) + " / " + keys.length,
        );
        await Promise.all(
          chunk.map(async (k) => {
            try {
              const board = boards[k]?.board;
              if (board === "Pemantauan Khusus")
                throw Error("Papan pemantauan khusus");
              const payload = await get(k);
              inputs.push({ ...payload, board });
              rows.push(score({ ...payload, board }, base));
            } catch (e) {
              if (signal.aborted || String(e).includes("Batas Yahoo")) throw e;
              miss.push(
                k +
                  " · " +
                  (e instanceof Error ? e.message : "Data tidak tersedia"),
              );
            }
          }),
        );
      }
      if (signal.aborted) return;
      const {stats, experiment} = simulate(index,inputs,base.date);
      const out = {
        session:shortlist(index.filter((b:Input["daily"][number])=>new Date(b.time*1000).toISOString().slice(0,10)<=base.date),inputs.filter(i=>boards[i.code]?.board)),
        rows: rank(rows),
        research: context(index, inputs, base.date),
        evaluation: stats, experiment,
        unknownBoards: keys.filter(k => !boards[k]?.board).length,
        miss: miss.sort(),
        size: keys.length,
        base,
        scope,
        at: new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }),
      };
      set(out);
      pick("");
      type("");
      sort("Gabungan");
      try {
        localStorage.setItem(storageKey, JSON.stringify(out));
        const latest = [
          out,
          ...archive.filter(
            (x) => x.base.date !== out.base.date || x.scope !== out.scope,
          ),
        ].slice(0, 5);
        saveArchive(latest);
        localStorage.setItem(storageKey + "-history", JSON.stringify(latest));
      } catch {
        msg("Laporan tersedia untuk sesi ini. Penyimpanan browser penuh.");
      }
    } catch (e) {
      msg(signal.aborted ? "Penyusunan dibatalkan." : String(e));
    } finally {
      progress("");
    }
  }
  const rows = (data?.rows || [])
    .filter((r) => r.code.includes(query.toUpperCase()))
    .sort((a, b) =>
      order === "Teknikal"
        ? b.tech - a.tech
        : order === "Fundamental"
          ? b.fund - a.fund
          : 0,
    );
  const r = rows.find((x) => x.code === focus) || rows[0];
  return (
    <div className="research">
      <div className="headline">
        <h1>Riset Harian</h1>
        <div className="tools">
          <select
            aria-label="Cakupan riset"
            disabled={!!busy}
            value={scope}
            onChange={(e) => select(e.target.value)}
          >
            {activeList.length > 0 && <option>30 teraktif</option>}
            <option>Saham dimuat</option>
            <option>Watchlist</option>
          </select>
          {busy ? (
            <button onClick={() => ctl.current?.abort()}>{busy} · Batal</button>
          ) : (
            <button
              className="active"
              disabled={!symbols.length && scope !== "Watchlist"}
              onClick={run}
            >
              <RefreshCw size={16} /> Susun laporan (
              {scope === "Watchlist"
                ? favorites.length
                : scope === "30 teraktif"
                  ? Math.min(activeList.length, 30)
                  : symbols.length}
              )
            </button>
          )}
          {data && (
            <>
              <button onClick={() => exportRows(data)}>
                <Download size={16} /> CSV
              </button>
              <button onClick={() => window.print()}>
                <Printer size={16} /> Cetak
              </button>
            </>
          )}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {!data ? (
        <section>
          <h2>Persiapan sesi berikutnya</h2>
          <p>
            Susun laporan dari saham yang dimuat atau watchlist. Untuk cakupan
            lebih luas, jalankan pemindaian di Scanner terlebih dahulu.
          </p>
        </section>
      ) : (
        <>
          {archive.length > 1 && (
            <select
              aria-label="Arsip laporan"
              value={data.at}
              onChange={(e) => {
                set(archive.find((x) => x.at === e.target.value) || null);
                pick("");
                type("");
                sort("Gabungan");
              }}
            >
              {archive.map((x) => (
                <option key={x.at} value={x.at}>
                  {x.base.date} · {x.scope} ({x.size})
                </option>
              ))}
            </select>
          )}
          <div className="asof">
            {data.scope === "30 teraktif" &&
              "Seleksi berdasarkan estimasi nilai transaksi intraday Scanner · "}
            Sesi acuan <b>{data.base.date}</b> · {data.scope} · Disusun{" "}
            {data.at} WIB · Laporan tersimpan tidak diperbarui otomatis.
          </div>
          <div className="stats">
            <section>
              IHSG · penutupan<h1>{fmt(data.base.index)}</h1>
              <span className={data.base.change >= 0 ? "up" : "down"}>
                {pct(data.base.change)}
              </span>{" "}
              sehari
              {data.base.regime && <p title="Tutup di atas/bawah SMA20 dan arah perubahan 5 sesi">Tren · {data.base.regime}</p>}
            </section>
            <section>
              Cakupan laporan
              <h1>
                {data.rows.length} / {data.size}
              </h1>
              {data.miss.length} tidak diperingkat
            </section>
            <section>
              Unggul dari IHSG
              <h1>{data.rows.filter((x) => x.vs > 0).length} saham</h1>IHSG{" "}
              {pct(data.base.five)} · 5 sesi
            </section>
            <section>
              Filter sesi berikutnya
              <h1>{data.base.regime==="Bearish"?"Kas · bearish":data.session?.lists[7].picks.length===5?"5 pantauan":"Kas · belum cukup"}</h1>
              Mean reversion + filter
            </section>
          </div>
          {!!data.unknownBoards && <p role="status">Papan belum terverifikasi untuk {data.unknownBoards} kode. Periksa Master emiten di Scanner sebelum mengandalkan filter Pemantauan Khusus.</p>}
          {data.session&&<section className="next15"><h2>Tinjauan dari cakupan laporan · {data.base.date}</h2>
          <p>IHSG {data.base.regime} · {data.session.eligible} saham likuid. {data.session.lists[7].picks.length===5?"Lima kandidat lolos syarat.":"Tidak ada grup lengkap yang lolos filter. Daftar berikut hanya pembanding tanpa filter."} Ranking teknikal ini terpisah dari skor gabungan. Hasil 2026 setelah slippage belum positif.</p>
          <div className="tools">{(data.session.lists[7].picks.length===5?data.session.lists[7]:data.session.lists[6]).picks.map(x=><a key={x.code} href={"https://stockbit.com/symbol/"+x.code.toLowerCase()} target="_blank" rel="noreferrer">{x.code} · {fmt(x.z)} ATR</a>)}<button onClick={()=>open(11,"")}>Evaluasi strategi →</button></div></section>}
          <Evidence data={data} />
          {data.evaluation && <section>
            <details>
              <summary>Backtest teknikal · Top 5 / Top 10 · H+1, H+3, H+5</summary>
              <p>Daftar saat ini, bukan konstituen historis. Skor teknikal dihitung ulang per penutupan tanpa fundamental. Bukan uji skor gabungan.</p>
              <table><thead><tr>{["Grup","Keluar","Sampel sesi","Dilewati","Menang / saham","Neto rata-rata","IHSG bruto"].map(t => <th key={t}>{t}</th>)}</tr></thead>
                <tbody>{data.evaluation.map(s => <tr key={`${s.size}-${s.h}`}>
                  <td>Top {s.size}</td><td>H+{s.h}</td><td>{s.count}</td><td>{s.skipped}</td>
                  <td>{s.count ? pct(100*s.wins/(s.count*s.size)) : "—"}</td>
                  <td className={s.count ? (s.total >= 0 ? "gain" : "loss") : ""}>{s.count ? pct(s.total/s.count) : "—"}</td>
                  <td>{s.count ? pct(s.benchmark/s.count) : "—"}</td></tr>)}</tbody>
              </table>
              <p>Beli saat buka H+1 · jual saat tutup H+n · biaya 0,15% / 0,25% · tanpa slippage. Sampel tumpang tindih, bobot sama. Sesi dengan anggota kurang tidak diuji; harga transaksi tak lengkap melewatkan seluruh grup.</p>
            </details>
          </section>}
          {data.research && <div className="grid">
            <section>
              <h2>Rotasi sektor · {data.research.covered}/{data.size} saham</h2>
              <table><thead><tr><th>Sampel</th><th>5 sesi lalu</th><th>5 terbaru</th><th>Δ poin %</th></tr></thead>
                <tbody>{data.research.rotation.map(g => <tr key={g.name}>
                  <td>{g.name} · {g.codes.join(", ")}</td><td>{pct(g.prior)}</td><td>{pct(g.recent)}</td>
                  <td className={g.change >= 0 ? "gain" : "loss"}>{fmt(g.change)}</td>
                </tr>)}</tbody></table>
              <p>Perubahan rata-rata imbal hasil dua periode berurutan, bobot sama. Kelompok internal, bukan indeks sektoral. Kode tanpa pemetaan atau harga pembanding dilewati.</p>
            </section>
            <section>
              <h2>Kalender aksi korporasi · {data.research.fetched}/{data.size} kode</h2>
              <a href="https://web.ksei.co.id/ksei-calendar" target="_blank" rel="noreferrer">Jadwal resmi mendatang di KSEI ↗</a>
              <div style={{maxHeight:175,overflow:"auto"}}>
                {data.research.events.map((e,i) => <p className="metric" key={i}>{e.date} <b>{e.code}</b> {e.kind}</p>)}
              </div>
              <p>Yahoo · riwayat 6 bulan. Tanggal ex bukan tanggal pembayaran. Daftar kosong bukan bukti tidak ada aksi.</p>
            </section>
          </div>}
          <div className="grid ranked">
            <section>
              <h2>Peringkat pantauan</h2>
              <div className="tools">
                <input
                  placeholder="Cari kode"
                  value={query}
                  onChange={(e) => type(e.target.value)}
                />
                {["Gabungan", "Teknikal", "Fundamental"].map((x) => (
                  <button
                    key={x}
                    className={order === x ? "active" : ""}
                    onClick={() => {
                      sort(x);
                      pick("");
                    }}
                  >
                    {x}
                  </button>
                ))}
              </div>
              <div className="ranklist">
                <table>
                  <thead>
                    <tr>
                      {[
                        "#",
                        "Kode",
                        "Tutup",
                        "1 hari",
                        "21 sesi",
                        "Teknikal",
                        "Fund.",
                        "Skor",
                      ].map((x) => (
                        <th key={x}>{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((x, i) => (
                      <tr
                        key={x.code}
                        className={r === x ? "active" : ""}
                        onClick={() => pick(x.code)}
                      >
                        <td>{i + 1}</td>
                        <td>
                          <button
                            className="star"
                            aria-label={"Favorit " + x.code}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggle(x.code);
                            }}
                          >
                            <Star
                              size={15}
                              fill={
                                favorites.includes(x.code) ? "#ffd255" : "none"
                              }
                            />
                          </button>
                          <b>{x.code}</b>
                        </td>
                        <td>{fmt(x.price)}</td>
                        <td>
                          <span className={x.delta >= 0 ? "gain" : "loss"}>
                            {pct(x.delta)}
                          </span>
                        </td>
                        <td>{chart(x)}</td>
                        <td>{x.tech}</td>
                        <td>{x.fund}</td>
                        <td>
                          <b>{fmt(x.total)}</b>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!rows.length && <p>Tidak ada saham yang cocok.</p>}
              {!!data.miss.length && (
                <details className="archive">
                  <summary>{data.miss.length} saham tanpa peringkat</summary>
                  {data.miss.map((x) => (
                    <p key={x}>{x}</p>
                  ))}
                </details>
              )}
            </section>
            {r && (
              <section className="breakdown">
                <h1>
                  <b>{r.code}</b>　{fmt(r.total)} <small>/ 100</small>
                </h1>
                {data.research && <div>
                  <h2>Valuasi indikatif · FY {r.year}</h2>
                  <p>PER <b>{r.valuation?.per ? fmt(r.valuation.per)+"×" : "—"}</b>　PBV <b>{r.valuation?.pbv ? fmt(r.valuation.pbv)+"×" : "—"}</b></p>
                  <p>Harga tutup × saham akhir tahun / laba atau ekuitas. Hanya IDR, penyebut positif. Periksa perubahan jumlah saham. Tidak masuk skor.</p>
                </div>}
                {[r.technical, r.fundamental].map((items, i) => (
                  <div key={i}>
                    <h2>
                      {i ? "Fundamental · " + r.year : "Teknikal · harian"}
                      <b>{i ? r.fund : r.tech}</b>
                    </h2>
                    <progress max={100} value={i ? r.fund : r.tech} />
                    {items.map(([label, value, n, max]) => (
                      <div className="factor" key={label}>
                        <span>{label}</span>
                        <span>{value}</span>
                        <b>
                          {n}/{max}
                        </b>
                      </div>
                    ))}
                  </div>
                ))}
                <div className="reason">
                  <b>Rencana observasi</b>
                  <p>
                    Support / resistance · 20 sesi sebelumnya<br />
                    {fmt(r.low)} – {fmt(r.high)}
                  </p>
                  {r.risk && <p>ATR 14 · {fmt(r.risk.atr)}<br />
                    Batas risiko indikatif · {r.risk.stop === null ? "—" : fmt(r.risk.stop)}<br />
                    <small>Tutup − 2 × ATR · bukan order, belum dibulatkan ke fraksi harga.</small></p>}
                  {r.price > r.high
                    ? "Harga sudah melewati batas atas. Cek apakah level tersebut bertahan."
                    : r.price < r.low
                      ? "Harga di bawah rentang. Periksa apakah kembali di atas batas bawah."
                      : "Amati reaksi di batas atas dan bawah saat sesi berikutnya."}{" "}
                  Konfirmasi harga terbaru di Stockbit.
                </div>
                {symbols.includes(r.code) ? (
                  <div className="tools">
                    {["Teknikal", "Fundamental", "Workspace"].map((x, i) => (
                      <button
                        key={x}
                        onClick={() => open([7, 8, 3][i], r.code)}
                      >
                        {x}
                      </button>
                    ))}
                  </div>
                ) : (
                  <a
                    href={"https://stockbit.com/symbol/" + r.code.toLowerCase()}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Lihat di Stockbit ↗
                  </a>
                )}
              </section>
            )}
          </div>
        </>
      )}
      <details className="archive">
        <summary>Metode · 65% teknikal + 35% fundamental</summary>
        <p>
          Skor adalah prioritas riset, bukan probabilitas untung. Teknikal
          memakai EMA, penutupan, selisih return 5 sesi dalam poin persentase,
          volume relatif 20 sesi dan RSI. Setiap syarat mendapat poin penuh atau
          nol.
        </p>
        <p>
          Laba positif 30 poin. ROE atas ekuitas rata-rata ≥15% mendapat 40, ≥8%
          mendapat 25, positif mendapat 10. Pertumbuhan laba ≥10% mendapat 30,
          positif mendapat 15. Basis laba negatif atau nol mendapat 0 poin
          pertumbuhan. M = miliar mata uang laporan.
        </p>
        <p>
          Data harian dan tahunan Yahoo Finance. Papan pemantauan khusus
          dikecualikan bila teridentifikasi. Tahun laporan dapat berbeda.
          Periksa periode dan karakter sektor. Peringkat belum diuji historis,
          tidak memperhitungkan berita, biaya, atau kalender libur.
        </p>
      </details>
    </div>
  );
}
