import { test } from "node:test";
import {phase,period,summarize} from './research.ts';
test('research cutoff excludes crossing cohorts and empty samples stay null',()=>{
 assert.equal(phase('2027-01-01'),'Baru');
 assert.deepEqual(period({date:'2025-12-31'},[],[],Array(5).fill({time:Date.UTC(2026,0,2)/1000}),{}),[]);
 assert.equal(summarize([],{}).buckets[0].net,null);
});
test('missing exit never promotes rank six; bearish filter stays cash',()=>{
 const bars=Array.from({length:26},(_,i)=>({time:Date.UTC(2026,1,i+1)/1000,open:100,high:101,low:99,close:100,volume:20000000}));
 const dates=bars.map(b=>new Date(b.time*1000).toISOString().slice(0,10));
 const pool=Array.from({length:6},(_,j)=>({bars:bars.slice(0,21),vs:0,x:{code:String(j),prices:new Map(bars.slice(0,j?26:25).map((b,i)=>[dates[i],b]))}}));
 const [raw,filtered]=period({date:dates[20],regime:'Bearish'},pool,dates.slice(1,21),bars.slice(21),{});
 assert.equal(raw.net,null); assert.equal(raw.missing,true);assert.equal(raw.trades.at(-1).code,'4');assert.equal(filtered.trades.length,0);
});
import {archive} from './archive.ts';
test('archive rejects empty market and invalid candles instead of filling',()=>{
  assert.throws(()=>archive({index:[],series:{},boards:{},master:0}),/belum cukup/);
  assert.throws(()=>archive({index:[[0,null,null,null,null,null]],series:{},boards:{},master:0}),/tidak valid/);
});
import { context } from "./context.ts";
import { valuation } from "./rating.ts";
test("Fiscal shares, positive denominators and rupiah only", () => {
  const y = {currency:"IDR", OrdinarySharesNumber:10, NetIncome:50, StockholdersEquity:500};
  assert.deepEqual(valuation(100,y), { per:20, pbv:2 });
  assert.equal(valuation(100,{...y,currency:"USD"}),null);
  assert.equal(valuation(100,{...y,NetIncome:-1}).per,null);
  assert.equal(valuation(100,{...y,OrdinarySharesNumber:0}),null);
});
test("Sector cohorts use exact session boundaries, exclude unavailable peers and future prices", () => {
  const daily = bench.map((b,i)=>({...b,close:i<5?100:i<10?125:i===10?150:999}));
  const result=context(bench,[{code:"BBCA",daily},{code:"BBRI",daily:daily.filter((_,i)=>i!==5)},
    {code:"XXXX",daily},{code:"BMRI",daily:bench}],"2026-02-11");
  assert.equal(result.covered,2);
  assert.equal(result.rotation[0].prior,12.5);
  assert.ok(Math.abs(result.rotation[0].change+2.5)<1e-8);
});
import { evaluate } from "./ranking.ts";
const bench = Array.from({length:26}, (_,i) => ({open:100,close:100,high:101,low:99,volume:100,time:Date.UTC(2026,1,i+1,9)/1000}));
const group = Array.from({length:10}, (_,i) => ({ code:`T${i}`, annual:[], daily:bench.map((b,j) => j === 25 ? {...b,close:i<5 ? 90 : 110,high:110,low:90} : b) }));
test("Ranks use information at close, not future winners; next open, both fees", () => {
  const result = evaluate(bench,group,"2026-02-26");
  assert.deepEqual(result.map(s=>s.count), [5,3,1,5,3,1]);
  assert.equal(result[2].wins,0);
  assert.equal(result[5].wins,5);
  assert.ok(Math.abs(result[2].total - 100*(90*0.9975/(100*1.0015)-1)) < 1e-9);
});
test("No substitution for missing exit; no unfinished sessions", () => {
  const missing = [{...group[0],daily:bench.slice(0,-1)},...group.slice(1)];
  assert.equal(evaluate(bench,missing,"2026-02-26")[2].skipped,1);
  assert.equal(evaluate(bench,group,"2026-02-25")[2].count,0);
  assert.equal(evaluate(bench,group.slice(0,9),"2026-02-26")[5].count,0);
});
import assert from "node:assert/strict";
import { simulate } from "./ranking.ts";
import { exitTrade, metrics, walk, liquid, cohort } from "./walk.ts";
test("ATR handles both barriers, adverse gaps, targets and missing sessions",()=>{
  const c=bench[0];
  assert.equal(exitTrade([{...c,high:108,low:96}],3,1).reason,"stop");
  assert.equal(exitTrade([{...c,high:108}],3,1).reason,"target");
  const gap=exitTrade([c,{...c,open:90,low:88}],3,1);
  assert.ok(Math.abs(gap.net-100*(90*0.999*0.9975/(100*1.001*1.0015)-1))<1e-9);
  assert.equal(exitTrade([c,undefined,c,c,c],3,1),null);
  assert.equal(exitTrade(Array(5).fill(c),3,1).reason,"time");
});
test("Liquidity checks dates and turnover; no replacement after selection",()=>{
  const bars=bench.slice(0,20).map(b=>({...b,volume:1e7})),dates=bars.map(b=>day(b.time));
  assert.ok(liquid(bars,dates));assert.ok(!liquid(bench.slice(0,20),dates));
  assert.ok(!liquid(bars,dates.slice(1)));
  const picks=Array.from({length:6},(_,i)=>({atr:3,liquid:true,prices:new Map(i?dates.map((d,j)=>[d,bars[j]]):[])}));
  assert.deepEqual(cohort("H","Bullish",picks,dates.slice(0,5)).returns,[null,null,null]);
});
test("Walk-forward freezes choices for each fold and keeps bearish cash",()=>{
  const p=Array.from({length:14},(_,i)=>({date:String(i),regime:i===8?"Bearish":"Sideways",eligible:6,returns:[0,1,0]}));
  const a=walk(p);p[8].returns[2]=50;const b=walk(p);
  assert.deepEqual(a.folds[0],b.folds[0]);assert.notEqual(a.folds[1].rule,b.folds[1].rule);
  assert.equal(a.results[4].count,5);assert.equal(a.results[4].expectancy,0.5);
  assert.equal(a.idle,1);assert.equal(walk(p.slice(0,8)).folds.length,0);
});
test("Group returns compound and drawdown uses previous peak",()=>{
  const x=metrics([10,null,-5]);assert.equal(x.win,50);assert.equal(x.factor,2);
  assert.equal(x.expectancy,2.5);assert.ok(Math.abs(x.drawdown+5)<1e-8);
  assert.ok(Math.abs(x.total-4.5)<1e-8);assert.equal(metrics([]).total,null);
});
import { entryStatus, day } from "./rating.ts";
import { peers } from "./context.ts";
test("EMA distance guard boundaries",()=>{
  assert.equal(entryStatus(null),"ATR tidak valid");
  assert.equal(entryStatus(-0.01),"Di bawah tren");
  assert.equal(entryStatus(1.5),"Dalam rentang");
  assert.equal(entryStatus(1.501),"Jangan kejar");
});
test("Peer returns exclude self, valuation excludes mismatched fiscal years",()=>{
  const a={code:"BMRI",vs:4,year:"2025",valuation:{per:100,pbv:100}};
  const b={...a,code:"BBRI",vs:2,valuation:{per:8,pbv:2}};
  const c={...a,code:"BBCA",vs:0,year:"2024"};
  assert.deepEqual(peers(a,[a,b,c]),{sector:"Keuangan",count:2,relative:3,per:8,pbv:2});
  assert.equal(peers(a,[a]).relative,null);
});
test("Holdout isolates all training exits; changing test returns leaves choices fixed",()=>{
  const series=Array.from({length:100},(_,i)=>({...bench[0],time:bench[0].time+i*86400}));
  const run=price=>simulate(series,group.map(x=>({...x,daily:series.map((b,i)=>i<76?b:{...b,close:price,high:price+1,low:price-1})})),day(series[99].time)).experiment;
  const a=run(105), b=run(95);
  assert.equal(a.start,day(series[76].time));
  assert.deepEqual(a.lab.map(x=>[x.trained,x.tested]),[[55,23],[53,21],[51,19]]);
  for(const [i,x] of a.lab.entries()) {
    assert.equal(x.training,b.lab[i].training);
    assert.equal(x.rule,b.lab[i].rule);
    assert.ok(x.net>0 && b.lab[i].net<0);
  }
  assert.equal(simulate(bench,group,day(bench[25].time)).experiment.lab[0].rule,null);
});
import { score, rank, reference, riskLevels } from "./rating.ts";

const daily = Array.from({ length: 22 }, (_, i) => ({
  time: Date.UTC(2026, 1, i + 1, 9) / 1000,
  open: 100 + i,
  close: 100 + i,
  high: 101 + i,
  low: 99 + i,
  volume: i === 21 ? 130 : 100,
}));
const base = reference(daily, daily.at(-1).time + 8 * 3600);
const annual = [
  {
    currency: "IDR",
    end: "2025-12-31",
    NetIncome: 20,
    StockholdersEquity: 110,
  },
  { currency: "IDR", end: "2024-12-31", NetIncome: 15, StockholdersEquity: 90 },
];
const sample = { code: "TEST", daily, annual };
test("ATR includes gaps; zero range does not suggest a stop", () => {
  assert.deepEqual(riskLevels(daily), { atr:2, stop:117 });
  const gap = [...daily.slice(0,-1), { ...daily.at(-1), high:140,low:138,close:139 }];
  assert.equal(riskLevels(gap).atr, (13*2+20)/14);
  assert.equal(riskLevels(bench.map(b=>({...b,high:100,low:100}))).stop,null);
  assert.equal(riskLevels(daily.slice(0,14)),null);
});
test("IHSG regime requires SMA20 and five-session direction", () => {
  assert.equal(base.regime,"Bullish");
  const now = daily.at(-1).time+8*3600;
  assert.equal(reference(daily.map(b=>({...b,close:300-b.close})),now).regime,"Bearish");
  assert.equal(reference(daily.map(b=>({...b,close:100})),now).regime,"Sideways");
  assert.equal(reference(daily.slice(-10),now).regime,"Belum cukup data");
});
test("Prior close is used through 16:24 WIB; old data rejected", () => {
  const t = daily.at(-1).time;
  assert.equal(reference(daily, t + 7 * 3600 + 24 * 60).date, "2026-02-21");
  assert.equal(reference(daily, t + 7 * 3600 + 25 * 60).date, "2026-02-22");
  assert.throws(() => reference(daily, t + 8 * 86400));
});
test("Separate scores and weighted result, no look-ahead", () => {
  const x = score(sample, base);
  assert.equal(x.tech, 65);
  assert.equal(x.fund, 100);
  assert.equal(x.roe, 20);
  assert.equal(x.total, 77.25);
  assert.equal(x.high, 121);
  const next = { ...daily.at(-1), time: daily.at(-1).time + 86400, close: 500 };
  assert.deepEqual(score({ ...sample, daily: [...daily, next] }, base), x);
});
test("Exclude missing, incompatible and stale reports; never impute zero", () => {
  for (const patch of [
    { board: "Pemantauan Khusus" },
    { annual: [] },
    { daily: daily.slice(0, -1) },
    { annual: [annual[0], { ...annual[1], currency: "USD" }] },
    { annual: annual.map((x) => ({ ...x, end: x.end.replace("202", "201") })) },
  ])
    assert.throws(() => score({ ...sample, ...patch }, base));
});
test("Ranking is stable for equal scores and ignores input order", () => {
  const a = score(sample, base);
  assert.deepEqual(
    rank([a, { ...a, code: "ABCD" }, { ...a, code: "BEST", total: 90 }]).map(
      (x) => x.code,
    ),
    ["BEST", "ABCD", "TEST"],
  );
});
