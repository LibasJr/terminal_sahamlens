import {limitLab} from './limit.ts';
import {validate} from './validation.ts';
import {compare,shortlist} from './evaluation.ts';
import {summarize,type Actions,type Groups} from './research.ts';
import {simulate} from './ranking.ts';
import {day} from './rating.ts';
import {metrics} from './walk.ts';
import type {EntryAction} from './entryFilter.ts';
type Rows=number[][];
export type ArchiveSource = {
  actions?: Actions;
  entryActions?: Record<string,EntryAction[]>;
  index: Rows;
  series: Record<string,Rows>;
  boards: Record<string,string>;
  master: number;
};
function decode(rows:Rows){
  return rows.map(([time,open,high,low,close,volume],i)=>{
    if(![time,open,high,low,close,volume].every(Number.isFinite)||time%86400!==0||
       (i && time<=rows[i-1][0])||volume<0||low<=0||low>Math.min(open,close)||high<Math.max(open,close))
      throw Error('Arsip tidak valid. Perbarui riwayat.');
    return {time,open,high,low,close,volume};
  });
}
export function archiveInputs({index,series,boards}: ArchiveSource) {
  const ihsg=decode(index), dates=new Map(ihsg.map((b,i)=>[day(b.time),i]));
  let complete=0, bars=0, excluded=0;
  const inputs=Object.entries(series).map(([code,rows])=>{
    const daily=decode(rows).filter(b=>dates.has(day(b.time)));
    bars+=daily.length;
    if(daily.length===index.length)complete++;
    if(boards[code]==='Pemantauan Khusus')excluded++;
    return {code,board:boards[code],annual:[],daily};
  });
  if(!inputs.length||ihsg.length<26)throw Error('Arsip belum cukup');
  return {ihsg,inputs,dates,bars,complete,excluded};
}

export function archive(source: ArchiveSource, options?: {capital:number;risk:number}){
  const { ihsg, inputs, dates, bars, complete, excluded } = archiveInputs(source);
  const { master, actions = {} } = source;
  const last=day(ihsg.at(-1)!.time);
  const groups:Groups=[];
  const {stats,experiment:{forward}}=simulate(ihsg,inputs,last,{groups,actions,expand:true});
  const original=groups.filter(g=>!g.extra);
  let equity=100, benchmark=100;
  const curve=forward.usedPeriods.map(p=>{
    const i=dates.get(p.date)!;
    equity*=1+p.adaptive/100;
    benchmark*=ihsg[i+5].close/ihsg[i+1].open;
    return {...p,end:day(ihsg[i+5].time),equity,benchmark};
  });
  const regimes=[...new Set(curve.map(p=>p.regime))].map(name=>({name,...metrics(curve.filter(p=>p.regime===name).map(p=>p.adaptive))}));
  return {limit:limitLab(groups,ihsg,inputs,options?.capital,options?.risk),validation:validate(groups),evaluation:compare(original),next:shortlist(ihsg,inputs),research:summarize(original,actions),stats,forward,curve,regimes,master,count:inputs.length,complete,excluded,bars,sessions:ihsg.length,first:day(ihsg[0].time),last};
}
