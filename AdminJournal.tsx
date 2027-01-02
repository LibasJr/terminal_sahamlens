import { useEffect, useState } from "react";
import type { Journal } from "./SessionPlanner";
import type { sessionPlan } from "./sessionPlan";

const number = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format;
const wib = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta",
});
const dateTime = (t: number | null) => t == null ? "—" : wib.format(t * 1000) + " WIB";
const price = (n?: number) => n == null ? "—" : "Rp" + number(n);
const signed = (n: number) => (n > 0 ? "+" : "") + number(n) + "%";

function useSnapshot<T>(url: string, refresh: number) {
  const [data, save] = useState<T | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const res = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (!res.ok) throw Error();
        const body: T = await res.json();
        if (!controller.signal.aborted) { save(body); setError(""); }
      } catch {
        if (!controller.signal.aborted) setError("Status terbaru belum bisa dibaca.");
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(read, 30_000);
      }
    }
    void read();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [url,refresh]);
  return {data,error};
}

function LoadState({ loading, error }: { loading: boolean; error: string }) {
  if (error) return <p className="admin-alert" role="alert">{error}{!loading && " Data yang tampil berasal dari pembacaan terakhir."}</p>;
  return loading ? <p role="status">Memuat data…</p> : null;
}

type Run = {
  id: number; label: string; source: string; started: number; finished: number | null;
  status: string; note: string | null; processed: number | null; failed: number | null; imported: number | null;
};

export function AdminJobs({ refresh }: { refresh: number }) {
  const { data, error } = useSnapshot<{rows: Run[]}>("/api/admin/job-history",refresh);
  const [job, select] = useState("");
  const [page, turn] = useState(0);
  const rows = data?.rows.filter(row => !job || row.label===job) ?? [];
  const current = Math.min(page,Math.max(0,Math.ceil(rows.length/20)-1));
  const terms: { [key: string]: string } = {
    running:"Berjalan", done:"Selesai", partial:"Ada catatan", failed:"Gagal", unconfirmed:"Akhir belum dilaporkan",
  };
  return <section className="admin-inspection">
    <h2>Riwayat Job</h2>
    <p>Riwayat dimulai saat pencatatan aktif. Tampilan memuat hingga 150 putaran terakhir.</p>
    <LoadState loading={!data} error={error} />
    {data && <>
      <div className="tools"><label>Jenis job <select value={job} onChange={e=>{select(e.target.value);turn(0);}}>
        <option value="">Semua job</option>
        {[...new Set(data.rows.map(row=>row.label))].map(label=><option key={label}>{label}</option>)}
      </select></label></div>
      {rows.length ? <div className="admin-table" tabIndex={0} role="region" aria-label="Tabel riwayat job">
        <table><thead><tr>{["Job","Pemicu","Mulai","Selesai","Durasi","Status","Diproses","Gagal","Ditambahkan","Catatan"].map(x=><th key={x}>{x}</th>)}</tr></thead>
          <tbody>{rows.slice(current*20,(current+1)*20).map(row=><tr key={row.id}>
            <td>{row.label}</td><td>{row.source}</td><td>{dateTime(row.started)}</td><td>{dateTime(row.finished)}</td>
            <td>{row.finished == null ? "—" : number(Math.max(0,row.finished-row.started))+" dtk"}</td>
            <td className={row.status==="done"?"admin-ok":row.status==="running"?"":"admin-warn"}>{terms[row.status] ?? row.status}</td>
            <td>{row.processed ?? "—"}</td><td>{row.failed ?? "—"}</td><td>{row.imported ?? "—"}</td><td>{row.note ?? "—"}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p>Belum ada putaran yang tercatat.</p>}
      {rows.length > 20 && <div className="tools">
        <button disabled={!current} onClick={()=>turn(current-1)}>Sebelumnya</button>
        <span>{current*20+1}–{Math.min((current+1)*20,rows.length)} dari {number(rows.length)}</span>
        <button disabled={(current+1)*20>=rows.length} onClick={()=>turn(current+1)}>Berikutnya</button>
      </div>}
    </>}
  </section>;
}

const outcomeNames: { [key: string]: string } = {
  done:"Selesai", missing:"Data belum lengkap", late:"Terlambat terbit", changed:"Harga acuan berubah",
  waiting:"Menunggu sesi",
};

export function AdminJournal({ refresh }: { refresh: number }) {
  const { data, error } = useSnapshot<Journal>("/api/admin/signal-journal",refresh);
  const [date, setDate] = useState("");
  const [code, setCode] = useState("");
  const [horizon, setHorizon] = useState(5);
  const [filter, setFilter] = useState("");
  const plans = data?.plans.filter(row => !date || row.date===date) ?? [];
  const cash = plans.filter(row=>!row.plan.picks.length);
  const rows = plans.flatMap(record=>record.plan.picks.map(pick=>({
    record, pick, outcome: record.outcomes[pick.code]?.[horizon],
  }))).filter(row=>row.pick.code.includes(code.trim().toUpperCase()));
  const visible = rows.filter(row=>!filter || (row.outcome?.state ?? "waiting")===filter);
  const net = visible.flatMap(row=>row.outcome?.net ?? []);
  return <section className="admin-inspection">
    <h2>Audit Jurnal Sinyal</h2>
    <p>Rencana asli dan hasil simulasi dari hingga 90 sesi acuan. Hasil memakai biaya yang tersimpan saat rencana tercatat.</p>
    <LoadState loading={!data} error={error} />
    {data && <>
      <div className="tools">
        <label>Sesi acuan <select value={date} onChange={e=>setDate(e.target.value)}>
          <option value="">Semua sesi</option>{data.plans.map(row=><option key={row.date}>{row.date}</option>)}
        </select></label>
        <label>Kode <input value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="Cari kode"/></label>
        <label>Horizon <select value={horizon} onChange={e=>setHorizon(+e.target.value)}>
          {[1,3,5].map(h=><option key={h} value={h}>H+{h}</option>)}
        </select></label>
        <label>Status <select value={filter} onChange={e=>setFilter(e.target.value)}>
          <option value="">Semua status</option>{Object.entries(outcomeNames).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select></label>
      </div>
      <dl className="admin-counts">
        <div><dt>Posisi dengan hasil</dt><dd>{number(net.length)} / {number(visible.length)}</dd></div>
        <div><dt>Posisi untung</dt><dd>{net.length ? number(100*net.filter(x=>x>0).length/net.length)+"%" : "—"}</dd></div>
        <div><dt>Rerata neto H+{horizon}</dt><dd>{net.length ? signed(net.reduce((a,b)=>a+b,0)/net.length) : "—"}</dd></div>
        <div><dt>Rencana kas pada sesi terpilih</dt><dd>{number(cash.length)}</dd></div>
      </dl>
      {visible.length ? <div className="admin-table" tabIndex={0} role="region" aria-label="Tabel audit hasil sinyal">
        <table><thead><tr>{["Sesi acuan","Tercatat","Kode","Aturan / versi","Skor","Harga acuan","Masuk H+1","Keluar H+"+horizon,"Biaya","Neto","Status"].map(t=><th key={t}>{t}</th>)}</tr></thead>
          <tbody>{visible.map(({ record,pick,outcome })=><tr key={record.date+pick.code}>
            <td>{record.date}</td><td>{dateTime(record.published)}</td><td>{pick.code}</td>
            <td title={record.plan.reason}>{record.plan.rule}<br/><small>{record.plan.version}</small></td>
            <td>{pick.tech}</td><td>{price(pick.price)}</td>
            <td>{price(outcome?.entry)}<br/><small>{outcome?.entry_day}</small></td>
            <td>{price(outcome?.exit)}<br/><small>{outcome?.exit_day}</small></td>
            <td><small>Beli {number(record.plan.costs.buyFee*100)}% · jual {number(record.plan.costs.sellFee*100)}%<br/>
              Slippage {number(record.plan.costs.slippage*100)}% per sisi</small></td>
            <td>{outcome?.net == null ? "—" : signed(outcome.net)}</td>
            <td>{outcomeNames[outcome?.state ?? "waiting"]}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p>Belum ada posisi untuk pilihan ini.</p>}
      {cash.length > 0 && <details open={!visible.length}>
        <summary>Rencana kas ({number(cash.length)})</summary>
        <div className="admin-table" tabIndex={0} role="region" aria-label="Tabel alasan rencana kas">
          <table><thead><tr><th>Sesi acuan</th><th>Tercatat</th><th>Alasan</th><th>Versi</th></tr></thead>
            <tbody>{cash.map(row=><tr key={row.date}><td>{row.date}</td><td>{dateTime(row.published)}</td><td>{row.plan.reason}</td><td>{row.plan.version}</td></tr>)}</tbody>
          </table>
        </div>
      </details>}
    </>}
  </section>;
}

type Plan = ReturnType<typeof sessionPlan>;
type Radar = Pick<Plan,"base"|"eligible"|"scope"> & {captured:number;groups:Plan["radar"]};

export function DailyRadar({ open }: { open: (page: number) => void }) {
  const [filtered, setFiltered] = useState(true);
  const {data,error} = useSnapshot<{status:string;radar:Radar|null}>("/api/daily-radar",0);
  const radar = data?.radar;
  return <article className="admin-monitor">
    <div className="admin-header"><div><h1>Radar Harian</h1><p>Kandidat riset dari penutupan Yahoo Finance di arsip terminal.</p></div>
      <button type="button" onClick={()=>open(1)}>Buka Scanner</button>
    </div>
    <LoadState loading={!data} error={error} />
    {data && !radar && <p>{data.status}</p>}
    {radar && <>
      <section>
        <dl className="admin-counts">
          <div><dt>Sesi acuan</dt><dd>{radar.base.date}</dd></div>
          <div><dt>IHSG</dt><dd>{radar.base.regime}</dd></div>
          <div><dt>Lolos teknikal dan likuiditas</dt><dd>{number(radar.eligible)} / {number(radar.scope)}</dd></div>
        </dl>
        <small>Radar disusun {dateTime(radar.captured)}. Maksimal lima kandidat per aturan.</small>
        <div className="tools"><label><input type="checkbox" checked={filtered} onChange={e=>setFiltered(e.target.checked)}/> Pakai filter pasar</label></div>
        {filtered && radar.base.regime==="Bearish" && <p className="admin-alert">IHSG bearish. Filter pasar menahan kandidat. Lepas tanda centang untuk meninjau hasil riset tanpa filter.</p>}
        {!filtered && <p className="admin-alert">Daftar ini untuk riset tanpa filter pasar.</p>}
      </section>
      {radar.groups.filter(group=>group.rule.endsWith(" + filter")===filtered).map(group=><section className="admin-inspection" key={group.rule}>
        <h2>{group.rule}</h2>
        {group.picks.length ? <div className="admin-table" tabIndex={0} role="region" aria-label={group.rule}>
          <table><thead><tr>{["Kode","Harga tutup","Skor teknikal","Vs IHSG","RVOL","Jarak EMA 21"].map(t=><th key={t}>{t}</th>)}</tr></thead>
            <tbody>{group.picks.map(row=><tr key={row.code}>
              <td><a href={"https://stockbit.com/symbol/"+row.code.toLowerCase()} target="_blank" rel="noreferrer">{row.code}</a></td>
              <td>{price(row.price)}</td><td>{row.tech}/100</td><td>{number(row.vs)} pp</td><td>{number(row.ratio)}×</td><td>{number(row.z)} ATR</td>
            </tr>)}</tbody>
          </table>
        </div> : <p>Belum ada kandidat yang lolos.</p>}
      </section>)}
    </>}
  </article>;
}
