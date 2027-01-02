import {trend,type Candle} from './engine.ts';
import {day,riskLevels,type Base} from './rating.ts';
import {liquid,exitTrade} from './walk.ts';
import {sectors} from './context.ts';
export type Actions=Record<string,[number,string,number][]>;
type Ranked={bars:Candle[];vs:number;x:{code:string;prices:Map<string,Candle>}};
const mean=(a:number[])=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
export const phase=(date:string)=>date<'2026'?'Awal':date<'2027'?'Uji 2026':'Baru';
export function features(b:Candle[],atr:number){
 const last=b.at(-1)!, prior=b.slice(-21,-1), {fast,slow}=trend(b);
 const z=(last.close-slow)/atr, up=last.close>b.at(-2)!.close;
 const volume=mean(prior.map(x=>x.volume))!;
 const hits=[true,fast>slow&&up&&z>=0&&z<=1,
   last.close>Math.max(...prior.map(x=>x.high))&&last.volume>=1.5*volume,up&&z<=-1];
 const tail=b.slice(-20), total=tail.reduce((s,x)=>s+x.volume,0);
 const cmf=total?tail.reduce((s,x)=>s+(x.high===x.low?0:x.volume*(2*x.close-x.high-x.low)/(x.high-x.low)),0)/total:null;
 return {hits,z,cmf};
}
export const ruleNames=['Dasar','Pullback','Breakout','Mean reversion']
export function qualifies(hits:boolean[],z:number,regime:string,i:number,filter:boolean){
 return hits[i]&&(!filter||(regime!=='Bearish'&&z<=1.5))
}
export function period(base:Base,ordered:Ranked[],dates:string[],future:Candle[],actions:Actions,expand=false){
 const next=future.map(b=>day(b.time)), end=next[4];
 if(phase(base.date)!==phase(end))return [];
 const pool=ordered.flatMap(({bars,x,vs})=>{
   const atr=riskLevels(bars)?.atr;
   if(!atr||bars.length<21||!liquid(bars,dates))return [];
   return [{x,vs,atr,quiet:bars.at(-1)!.volume<0.8*mean(bars.slice(-21,-1).map(b=>b.volume))!,...features(bars,atr)}];
 });
 const index=100*(future[4].close/future[0].open-1);
 const experiments=['RS + CMF','Koreksi volume rendah','Reversal RS','Pemimpin sektor'];
 const names=expand?[...ruleNames,...experiments]:ruleNames;
 const sectorMean=new Map<string,number>();
 for(const s of new Set(pool.map(p=>sectors[p.x.code]).filter(Boolean))){
   const peers=pool.filter(p=>sectors[p.x.code]===s);
   if(peers.length>=3)sectorMean.set(s,mean(peers.map(p=>p.vs))!);
 }
 const candidates=[
   pool.filter(p=>p.vs>0&&(p.cmf??0)>0&&p.z<=1.5),
   pool.filter(p=>p.quiet&&p.z<0&&p.z>=-2),
   pool.filter(p=>p.z<=-1).sort((a,b)=>a.vs-b.vs),
   pool.filter(p=>p.vs>0&&p.vs>(sectorMean.get(sectors[p.x.code])??Infinity))
 ];
 return names.flatMap((name,i)=>[false,true].map(filter=>{
   const rule=name+(filter?' + filter':'');
   const blocked=filter&&base.regime==='Bearish';
   const eligible=i<ruleNames.length?pool.filter(p=>qualifies(p.hits,p.z,base.regime,i,filter)):
      candidates[i-ruleNames.length].filter(p=>!filter||p.z<=1.5);
   const picks=blocked?[]:eligible.slice(0,5);
   const trades=picks.length<5?[]:picks.map(({x,atr,z,cmf})=>{
     const code=x.code,path=next.map(date=>x.prices.get(date)), result=exitTrade(path,atr,0);
     const events=actions[code]?.filter(([t])=>t>=future[0].time&&t<=future[4].time);
     const sector=sectors[code];
     const peers=sector?pool.filter(p=>p.x.code!==code&&sectors[p.x.code]===sector):[];
     const open=path[0]?.open, close=path[4]?.close;
     const gross=result&&open&&close?100*(close/open-1):null;
     const net=result?.net??null;
     const returns=[1,3].map(n=>exitTrade(path.slice(0,n),atr,0,n)?.net??null)
     returns.push(net,exitTrade(path,atr,1)?.net??null,exitTrade(path,atr,2)?.net??null)

     const status=!result?'Data hilang':!events?'Belum audit':events.length?'Aksi korporasi':
       net!>=0?'Tidak rugi':gross!>=0?'Biaya':gross!<index?'Tertinggal IHSG':'Turun bersama pasar';
     return {date:base.date,entry:next[0],end,rule,regime:base.regime,code,atr,open,close,gross,net,returns,index,status,z,cmf,sector,
       peers:peers.length,sectorExcess:mean(peers.map(p=>p.vs)),actions:events?.map(e=>e.join(':')).join('|')};
   });
   const missing=trades.some(t=>t.net===null);
   return {date:base.date,end,regime:base.regime,extra:i>=ruleNames.length,phase:phase(base.date),rule,trades,index,blocked,missing,
     net:missing?null:mean(trades.map(t=>t.net!))};
 }));
}
export type Groups=ReturnType<typeof period>;
export function summarize(groups:Groups,actions:Actions){
 const trades=groups.flatMap(g=>g.trades);
 const summaries=[...new Set(groups.map(g=>g.rule))].flatMap(rule=>['Awal','Uji 2026','Baru'].map(phase=>{
   const all=groups.filter(g=>g.phase===phase&&g.rule===rule), valid=all.filter(g=>g.net!==null);
   const clean=valid.filter(g=>g.trades.every(t=>t.actions===''));
   return {rule,phase,count:valid.length,missing:all.filter(g=>g.missing).length,cash:all.filter(g=>!g.trades.length).length,
     net:mean(valid.map(g=>g.net!)),index:mean(valid.map(g=>g.index)),clean:mean(clean.map(g=>g.net!)),checked:clean.length};
 }));
 const base=trades.filter(t=>t.rule==='Dasar'&&t.net!==null);
 const buckets=[false,true].map(hot=>{const rows=base.filter(t=>(t.z>1.5)===hot);return {hot,count:rows.length,net:mean(rows.map(t=>t.net!))}});
 const events=Object.values(actions).flat();
 return {summaries,trades,buckets,audited:Object.keys(actions).length,splits:events.filter(e=>e[1]==='splits').length, dividends:events.filter(e=>e[1]==='dividends').length};
}
