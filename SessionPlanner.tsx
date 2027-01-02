import { useEffect, useState } from "react";
import type { sessionPlan } from "./sessionPlan";

export type Outcome = {
  state: "done" | "missing" | "late" | "changed";
  entry_day: string; exit_day: string; net?: number; entry?: number; exit?: number;
};
export type PlanRecord = {
  date: string; published: number; plan: ReturnType<typeof sessionPlan>;
  outcomes: { [code: string]: { [h: number]: Outcome } };
};
export type Journal = { status: string; plans: PlanRecord[] };
const number = new Intl.NumberFormat("id-ID", {maximumFractionDigits:2}).format;
const wib = new Intl.DateTimeFormat("id-ID", {
  dateStyle:"medium", timeStyle:"short", timeZone:"Asia/Jakarta",
});
const horizons = [1,3,5];
const label = {missing:"Data belum lengkap",late:"Lewat pembukaan",changed:"Harga acuan berubah"};

function OutcomeCell({ outcome }: { outcome?: Outcome }) {
  if (!outcome) return <span>Menunggu sesi</span>;
  if (outcome.state === "done" && outcome.net !== undefined) {
    return <div title={`Buka ${outcome.entry_day} Rp${number(outcome.entry!)} · Tutup ${outcome.exit_day} Rp${number(outcome.exit!)}`}>
      <strong className={outcome.net >= 0 ? "admin-ok" : "admin-warn"}>{number(outcome.net)}%</strong>
      <small>{outcome.exit_day}</small>
    </div>;
  }
  return <span title={outcome.exit_day}>{outcome.state === "done" ? "—" : label[outcome.state]}</span>;
}

export function SessionPlanner() {
  const [data, save] = useState<Journal | null>(null);
  const [selected, select] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const response = await fetch("/api/session-plans", {cache:"no-store",signal:ctl.signal});
        if (!response.ok) throw Error();
        const journal: Journal = await response.json();
        if (!ctl.signal.aborted) { save(journal); setError(""); }
      } catch {
        if (!ctl.signal.aborted) setError("Jurnal belum bisa dibaca dari server.");
      } finally {
        if (!ctl.signal.aborted) timer = setTimeout(read,30_000);
      }
    }
    void read();
    return () => { ctl.abort(); clearTimeout(timer); };
  }, []);

  const record = data?.plans.find(row=>row.date===selected) ?? data?.plans[0];
  const plan = record?.plan;
  return <section className="session-plan" aria-label="Rencana sesi dan jurnal">
    <div className="headline">
      <div><h2>Rencana Sesi</h2><p>Rencana otomatis dari arsip penutupan Yahoo Finance.</p></div>
      {record && <label>Sesi acuan <select value={record.date} onChange={e=>select(e.target.value)}>
        {data?.plans.map(row=><option key={row.date}>{row.date}</option>)}
      </select></label>}
    </div>
    {error && <p className="admin-alert" role="alert">{error}{data && " Snapshot terakhir ditampilkan."}</p>}
    {!plan || !record ? <p role="status">{data?.status ?? (error ? "Data belum tersedia." : "Memuat rencana…")}</p> : <>
      <dl className="admin-counts">
        <div><dt>Kondisi IHSG</dt><dd>{plan.base.regime}</dd></div>
        <div><dt>Kandidat</dt><dd>{plan.picks.length ? number(plan.picks.length) : "Kas"}</dd></div>
        <div><dt>Lolos pemeriksaan teknikal dan likuiditas</dt><dd>{number(plan.eligible)} / {number(plan.scope)}</dd></div>
      </dl>
      <p>{plan.reason} <strong>{plan.rule}</strong> · {plan.version}</p>
      <small>{data?.status} · Harga acuan {record.date} · rencana tercatat {wib.format(record.published * 1000)} WIB</small>
      {plan.picks.length > 0 && <div className="admin-table" tabIndex={0} role="region" aria-label="Kandidat rencana sesi">
        <table><thead><tr>{["Kode","Skor teknikal","Tutup acuan","Jarak dari EMA 21","Vs IHSG","Batas risiko 2 ATR"].map(t=><th key={t}>{t}</th>)}</tr></thead>
          <tbody>{plan.picks.map(row=><tr key={row.code}>
            <td><a href={"https://stockbit.com/symbol/"+row.code.toLowerCase()} target="_blank" rel="noreferrer">{row.code}</a></td>
            <td>{row.tech}/100</td><td>Rp{number(row.price)}</td><td>{number(row.z)} ATR</td><td>{number(row.vs)} pp</td>
            <td>{row.stop==null?"—":"Rp"+number(row.stop)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      <h3>Jurnal validasi sinyal</h3>
      {plan.picks.length ? <div className="admin-table" tabIndex={0} role="region" aria-label="Hasil validasi sinyal">
        <table><thead><tr><th>Kode</th>{horizons.map(h=><th key={h}>H+{h} neto</th>)}</tr></thead>
          <tbody>{plan.picks.map(row=><tr key={row.code}><td>{row.code}</td>
            {horizons.map(h=><td key={h}><OutcomeCell outcome={record.outcomes[row.code]?.[h]} /></td>)}
          </tr>)}</tbody>
        </table>
      </div> : <p>Rencana ini tercatat sebagai kas. Tidak ada posisi untuk dievaluasi.</p>}
      <small>Simulasi masuk di harga buka H+1 dan keluar di harga tutup tiap horizon. Fee beli {number(plan.costs.buyFee*100)}%, fee jual {number(plan.costs.sellFee*100)}%, slippage {number(plan.costs.slippage*100)}% per sisi. Batas risiko ditampilkan sebagai referensi. Hasil jurnal mengikuti horizon tetap.</small>
    </>}
  </section>;
}
