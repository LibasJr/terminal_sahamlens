import {useEffect, useState} from "react";
type Status = {count:number; stamp:number; source:string; mode:string; warning:string};
export default function IssuerMaster() {
  const [row,setRow] = useState<Status>();
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  useEffect(() => {
    let active=true;
    const load=async()=>{
      try {
        const res=await fetch("/api/issuers",{cache:"no-store"});
        if (!res.ok) throw Error();
        const value=await res.json();
        if(active) setRow(value);
      } catch { if(active) setRow(undefined); }
    };
    void load(); const timer=setInterval(load,30000);
    return ()=>{active=false; clearInterval(timer);};
  },[]);
  async function upload(file: File) {
    setMessage("");setBusy(true);
    try {
      const res=await fetch("/api/issuers",{method:"POST",headers:{"X-SahamLens":"import","Content-Type":"text/csv"},body:file});
      const value=await res.json();
      if(!res.ok) throw Error(value.detail || "Impor gagal");
      setRow(value);setMessage("Impor selesai. Pindai ulang untuk memakai daftar ini.");
    } catch(e) {setMessage(e instanceof Error ? e.message : "Impor gagal");}
    finally {setBusy(false);}
  }
  return <details className="issuerMaster">
    <summary>Master emiten · {row ? `${row.count} kode` : "status belum tersedia"}</summary>
    <p>{row?.stamp ? `${row.source} · ${new Date(row.stamp*1000).toLocaleString("id-ID")} · bukan tanggal data BEI` : "Belum ada daftar aktif."}</p>
    <p>Periksa sumber: {row?.mode ?? "—"}. CSV UTF-8: code, name, listing_board. Daftar tidak boleh menghilangkan kode yang sudah ada.</p>
    <label>Impor master CSV <input type="file" accept=".csv,text/csv" disabled={busy} onChange={e=>{
      const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file) void upload(file);
    }} /></label>
    <p role="status">{[message,row?.warning].filter(Boolean).join(" · ")}</p>
  </details>;
}
