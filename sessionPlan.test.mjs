import test from "node:test";
import assert from "node:assert/strict";
import { sessionOutcome, sessionPlan } from "./sessionPlan.ts";
import { tradeCosts } from "./walk.ts";

const first = Date.UTC(2026,11,1)/1000;
const bar = (i, close=100) => ({
  time:first+i*86400,open:100,high:120,low:90,close,volume:100,
});

test("session horizons use the first open and each completed close after costs", () => {
  const path = [101,102,103,104,105].map((close,i)=>bar(i,close));
  for (const h of [1,3,5]) {
    const outcome = sessionOutcome(path.slice(0,h),2,tradeCosts,100,100);
    assert.equal(outcome.state,"done");
    assert.equal(outcome.entry,100);
    assert.equal(outcome.exit,path[h-1].close);
    const expect = 100*(path[h-1].close*.999*.9975/(100*1.001*1.0015)-1);
    assert.ok(Math.abs(outcome.net-expect)<1e-10);
  }
});

test("suspensions and adjusted reference prices do not yield paper profits", () => {
  assert.equal(sessionOutcome([bar(0),null,bar(2)],3,tradeCosts,100,100).state,"missing");
  assert.equal(sessionOutcome([{...bar(0),volume:0}],3,tradeCosts,100,100).state,"missing");
  assert.equal(sessionOutcome([bar(0)],3,tradeCosts,100,50).state,"changed");
});

test("a bearish market saves a cash plan rather than using unfiltered picks", () => {
  const index = Array.from({length:26},(_,i)=>[first+i*86400,500-i,501-i,499-i,500-i,1e8]);
  const series = Object.fromEntries(["AAAA","BBBB","CCCC","DDDD","EEEE"].map(code=>[code,
    index.map(([t],i)=>[t,1000-i,1003-i,996-i,1000-i,2e6])]));
  const source = {index,series,master:5,boards:Object.fromEntries(Object.keys(series).map(k=>[k,"Utama"]))};
  const plan = sessionPlan(source);
  assert.equal(plan.base.regime,"Bearish");
  assert.equal(plan.eligible,5);
  assert.deepEqual(plan.picks,[]);
});
