import {useState,useRef,useEffect} from 'react';
import type {archive} from './archive.ts';
type Report=ReturnType<typeof archive>;
const pct=(n:number|null)=>n===null?'—':n.toFixed(2)+'%';
function Research({r}:{r:Report['research']}){
 const [phase,choose]=useState('Uji 2026');
 const rows=r.summaries.filter(s=>s.phase===phase);
 function download(){
   const url=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));
   const a=document.createElement('a');a.href=url;a.download='audit-sahamlens.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 return <section className="research"><h3>Riset sinyal · H+5</h3>
 <p>{r.audited} seri dicocokkan ulang dengan Yahoo · {r.audited?`${r.splits} split · ${r.dividends} dividen`:'Jalankan python3 actions.py'}. Harga saja, bukan imbal hasil total.</p>
 <select aria-label="Periode riset" value={phase} onChange={e=>choose(e.target.value)}>{['Awal','Uji 2026','Baru'].map(x=><option key={x}>{x}</option>)}</select>
 <p>Top 5 likuid · rerata grup aktif vs IHSG bruto pada tanggal sama. Biaya beli/jual 0,15/0,25% + slippage 0,1% per sisi. Filter: hindari bearish dan harga di atas EMA21 + 1,5 ATR.</p>
 {!rows.some(x=>x.count+x.cash+x.missing)?<p>Belum ada periode lengkap.</p>:rows.map(s=><div key={s.rule}><b>{s.rule}</b> · {pct(s.net)} vs {pct(s.index)} · {s.count} aktif · {s.cash} kas · {s.missing} gagal · tanpa aksi terdeteksi {pct(s.clean)} ({s.checked})</div>)}
 <p>Dasar, seluruh arsip per posisi valid: {r.buckets.map(b=>`${b.hot?'>':'≤'} 1,5 ATR: ${pct(b.net)} (${b.count})`).join(' · ')}</p>
 <button disabled={!r.trades.length} onClick={download}>Audit JSON · {r.trades.length} posisi lintas aturan</button>
 <p>CMF20 adalah proksi volume, bukan arus dana aktual. Kekuatan sektor hanya untuk kelompok internal yang memiliki pembanding. Uji 2026 retrospektif; Baru mulai 2027.</p></section>;
}
function Chart({curve}:{curve:Report['curve']}){
 const [i,set]=useState(curve.length-1), point=curve[i];
 const values=[100,...curve.flatMap(p=>[p.equity,p.benchmark])];
 const min=Math.min(...values), span=Math.max(...values)-min||1;
 return <div><p>{point.end} · Adaptif {pct(point.equity-100)} · IHSG bruto {pct(point.benchmark-100)}</p>
 <svg viewBox="0 0 600 140" style={{width:'100%',maxWidth:680}}>
 {(['equity','benchmark'] as const).map((k,j)=><polyline key={k} stroke={j?'#ffbf62':'#39e6ca'} strokeWidth="2" fill="none" points={[100,...curve.map(p=>p[k])].map((v,t)=>`${600*t/curve.length},${135-130*(v-min)/span}`).join(' ')}/>)}
 <line x1={600*(i+1)/curve.length} x2={600*(i+1)/curve.length} y2="140" stroke="white"/></svg>
 <input aria-label="Periode evaluasi" style={{width:'100%'}} type="range" min={0} max={curve.length-1} value={i} onChange={e=>set(+e.target.value)}/>
 <p>Hijau: adaptif · Kuning: IHSG buka H+1 hingga tutup H+5, hanya grup yang sama.</p></div>;
}
export default function ArchivePanel(){
 const [data,result]=useState<Report>(),[status,message]=useState('');
 const ref=useRef<Worker|null>(null);
 useEffect(()=>()=>ref.current?.terminate(),[]);
 function run(){
   result(undefined);message('Menghitung…');
   function finish(error=''){ref.current?.terminate();ref.current=null;message(error)}
   try{
     const worker=ref.current=new Worker(new URL('./archive.worker.ts',import.meta.url),{type:'module'});
     worker.onerror=()=>finish('Perhitungan gagal');
     worker.onmessage=({data})=>{result(data.report);finish(data.error)};
     worker.postMessage(null);
   }catch(e){finish(String(e))}
 }
 const f=data?.forward;
 return <details className="archiveLab" style={{flexBasis:'100%',minWidth:0,overflow:'auto'}}>
 <summary>Strategy Lab · SQLite</summary>
 <button disabled={status==='Menghitung…'} onClick={run}>Uji arsip pasar</button> <span role="status">{status}</span>
 <p>Yahoo harian · teknikal saja. Master dan papan saat ini bisa membiaskan hasil historis. Cek Yahoo tidak menggantikan verifikasi BEI.</p>
 {data&&f&&<article>
 <Research r={data.research}/>
 <p>{data.first} — {data.last} · {data.sessions} sesi IHSG · {data.count}/{data.master} saham · {data.bars} bar cocok · {data.complete} seri lengkap · {data.excluded} pemantauan khusus dikecualikan.</p>
 <p>Beli 0,15% · jual 0,25%. Rerata per grup tumpang tindih, tanpa slippage. IHSG bruto.</p>
 {data.stats.map(s=><div key={`${s.size}-${s.h}`}>Top {s.size} H+{s.h} · {s.count} grup · {s.skipped} gagal eksekusi · {s.count?`${pct(s.total/s.count)} vs ${pct(s.benchmark/s.count)}`:'—'}</div>)}
 <h3>Walk-forward · Top 5 likuid · slippage 0,1% per sisi</h3>
 <p>{f.folds.length} putaran · {data.curve.length} grup valid · {f.missing} data hilang · {f.filtered} kurang kandidat · {f.untrained} kurang latih · {f.idle} kas dengan filter IHSG</p>
 {f.results.map(s=><div key={s.label}>{s.label} · {pct(s.total)} · {s.count} aktif · drawdown per grup {pct(s.drawdown)}</div>)}
 {!!data.curve.length&&<Chart curve={data.curve}/>}
 {data.regimes.map(s=><div key={s.name}>{s.name} · {s.count} grup · rerata adaptif {pct(s.expectancy)}</div>)}
 </article>}
 </details>;
}
