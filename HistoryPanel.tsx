import {useEffect,useState} from "react";
type Status = {stocks:number; aligned:number; bars:number; errors:Record<string,string>; running:boolean; done:number; total:number; session:string|null; message:string};
export default function HistoryPanel(){
  const [data,setData]=useState<Status>();
  const [error,setError]=useState("");
  const [pending,setPending]=useState(false);
  useEffect(()=>{
    if(pending) return;
    let active=true, timer:number;
    async function load(){
      try {
        const res=await fetch("/api/history",{cache:"no-store"});
        if(!res.ok) throw Error();
        const row:Status=await res.json();
        if(active){setData(row);timer=window.setTimeout(load,row.running?1500:60000);}
      } catch {if(active){setData(undefined);timer=window.setTimeout(load,10000);}}
    }
    void load();return ()=>{active=false;clearTimeout(timer);};
  },[pending]);
  async function start(){
    setPending(true);setError("");
    try {
      const res=await fetch("/api/history",{method:"POST",headers:{"X-SahamLens":"history"}});
      if(!res.ok) setError((await res.json()).detail);
    } catch {setError("Gagal menghubungi server");} finally {setPending(false);}
  }
  return <details className="historyPanel">
    <summary>Riwayat harian · {data?`${data.stocks} saham`:"status belum tersedia"}</summary>
    <button disabled={pending||data?.running} onClick={start}>Perbarui riwayat</button>
    <span role="status"> {error || (data?.total ? `${data.message} · ${data.done}/${data.total} termasuk IHSG`:"")}</span>
    {data && <><p>Yahoo · {data.bars.toLocaleString("id-ID")} bar saham · {data.aligned} bertanggal terakhir sama dengan IHSG ({data.session??"—"}).</p>
    <p>Gagal pada cek terakhir: {Object.keys(data.errors).length}. Riwayat lama tetap tersimpan.</p>
    {Object.entries(data.errors).map(([code,note])=><div key={code}>{code} · {note}</div>)}</>}
  </details>;
}
