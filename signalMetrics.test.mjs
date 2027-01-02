import test from "node:test";
import assert from "node:assert/strict";
import { recordCalibration, calibrationSummary, signalSummary } from "./signalMetrics.ts";
import { day, fundamentalScore } from "./rating.ts";

const bar = t => ({time: Date.UTC(2026,1,t)/1000,open:200,high:210,low:190,close:200,volume:6e6});
const history = Array.from({length:20}, (_,i)=>bar(i+1));
const future = Array.from({length:5}, (_,i)=>bar(21+i));

test("calibration uses the signal-date score and records missing future observations", () => {
  const table = {};
  const prices = new Map(future.map(b => [day(b.time), b]));
  recordCalibration(table, "2026-02-20", [
    {tech:80,bars:history,x:{prices}},
    {tech:80,bars:history,x:{prices:new Map()}},
    {tech:20,bars:history.map(x=>({...x,volume:0})),x:{prices}},
  ], history.map(b=>day(b.time)), future);
  const result = calibrationSummary(table);
  assert.equal(result[0].count,0);
  assert.equal(result[3].count,1);
  assert.equal(result[3].skipped,1);
  assert.ok(result[3].net < 0);
});

test("signal validation retains complete top five per horizon and tracks cash separately", () => {
  const base = {phase:"Uji 2026",rule:"Dasar"};
  const trades = Array.from({length:5}, (_,i)=>({returns:[1,2,i===0?null:3]}));
  const [h1,,h5] = signalSummary([{...base,trades},{...base,trades:[]}]);
  assert.deepEqual([h1.count,h1.net,h1.win,h1.cash,h1.skipped],[5,1,100,1,0]);
  assert.deepEqual([h5.count,h5.net,h5.win,h5.cash,h5.skipped],[0,null,null,1,1]);
});

test("fundamental audit excludes future fiscal years and checks comparability", () => {
  const row = {currency:"IDR",NetIncome:15,StockholdersEquity:100};
  const data = ["2026-12-31","2025-12-31","2024-12-31"].map(end=>({...row,end}));
  assert.equal(fundamentalScore(data,"2026-12-30").y.end,"2025-12-31");
  assert.throws(()=>fundamentalScore(data.slice(0,2),"2026-12-30"),/belum sebanding/);
});

import { historicalScore, statementsAsOf } from "./fundamentalHistory.ts";

test("published statements and restatements become eligible after the publication day", () => {
  const row = {code:"AAAA",period_end:"2024-12-31",published:"2025-02-01",currency:"IDR",
    net_income:10,equity:100,source_url:"https://example.invalid/report",publication_url:"https://example.invalid/date"};
  const original = {...row,period_end:"2023-12-31",net_income:9};
  const restated = {...row,published:"2026-02-01",net_income:30};
  const all = [restated,row,original];
  assert.equal(historicalScore(60,all,"2025-02-01"),null);
  assert.equal(historicalScore(60,all,"2025-02-02"),68.75);
  assert.equal(statementsAsOf(all,"2026-02-01").find(x=>x.end===row.period_end).NetIncome,10);
  assert.equal(statementsAsOf(all,"2026-02-02").find(x=>x.end===row.period_end).NetIncome,30);
});

test("matched calibration preserves the same observed returns and missing exits", () => {
  const table = {};
  const rows = ["2023-12-31","2024-12-31"].map(period_end=>({code:"AAAA",period_end,
    published:"2025-03-01",currency:"IDR",net_income:12,equity:100}));
  const combined = {versions:new Map([["AAAA",rows]]),combined:{},matched:{},coverage:{}};
  const prices = new Map(future.map(b=>[day(b.time),b]));
  recordCalibration(table,"2026-02-20",[
    {tech:59,bars:history,x:{code:"AAAA",prices}},
    {tech:90,bars:history,x:{code:"BBBB",prices}},
  ],history.map(b=>day(b.time)),future,combined);
  assert.equal(combined.coverage["Uji 2026"].covered,1);
  assert.equal(combined.coverage["Uji 2026"].eligible,2);
  for(const buckets of [combined.combined,combined.matched])
    assert.equal(calibrationSummary(buckets).reduce((sum,b)=>sum+b.count,0),1);
});
