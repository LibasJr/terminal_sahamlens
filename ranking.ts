import {period,type Actions,type Groups} from './research.ts';
import { cohort, liquid, walk } from "./walk.ts";
import { riskLevels, entryStatus, day, reference, technicalScore, type Input } from "./rating.ts";
import type { Candle } from "./engine.ts";
import { recordCalibration, type CalibrationBuckets, type CombinedCalibration } from "./signalMetrics.ts";

// Keep the selection fixed before checking any future fills.
const rules = ["Dasar", "Smart Entry", "Kekuatan relatif", "Kombinasi"];
const bucket = () => ({count:0, sum:0, skipped:0});
const average = (b: ReturnType<typeof bucket>) => b.count ? b.sum / b.count : null;

export function evaluate(index: Candle[], inputs: Input[], cutoff: string) {
  return simulate(index,inputs,cutoff).stats;
}
export function simulate(index: Candle[], inputs: Input[], cutoff: string, audit?:{groups:Groups;actions:Actions;expand?:boolean;calibration?:CalibrationBuckets;combined?:CombinedCalibration;onlyDiagnostics?:boolean}) {
  const sessions = index.filter(b => day(b.time) <= cutoff);
  if (!sessions.length || day(sessions.at(-1)!.time) !== cutoff)
    throw Error("Tanggal akhir IHSG tidak ditemukan");
  const universe = [...new Map(inputs.map(x => [x.code, x])).values()].map(x => ({
    ...x, prices: new Map(x.daily.map(b => [day(b.time), b])),
  }));
  const stats = [5, 10].flatMap(size => [1, 3, 5].map(h => ({
    size, h, count: 0, skipped: 0, wins: 0, total: 0, benchmark: 0,
  })));
  const split = 20 + Math.floor((sessions.length - 20) * 0.7);
  const periods: ReturnType<typeof cohort>[] = [];
  const trials = [1,3,5].map(h => ({ h, train:rules.map(bucket), test:rules.map(bucket) }));
  for (let i = 20; i < sessions.length - 1; i++) {
    if(audit?.onlyDiagnostics && (i % 5 !== 0 || i + 5 >= sessions.length)) continue;
    const base = reference(sessions.slice(0, i + 1), Date.parse(day(sessions[i].time)) / 1000 + 86399);
    const ordered = universe.flatMap(x => {
      try {
        const { bars, tech, vs, stretch } = technicalScore(x, base, Date.parse(base.date)/1000 + 86399);
        const entryBonus = entryStatus(stretch) === "Dalam rentang" ? 20 : 0;
        const relativeBonus = vs > 0 ? 20 : 0;
        return [{ x, bars, tech, vs, bonus:[0, entryBonus, relativeBonus, entryBonus + relativeBonus] }];
      } catch { return []; } // Ineligible at the decision date
    }).sort((a,b) => b.tech - a.tech || b.vs - a.vs || a.x.code.localeCompare(b.x.code));
    if (i % 5 === 0 && i+5 < sessions.length) {
      const dates = sessions.slice(i-19,i+1).map(b=>day(b.time));
      if(audit)audit.groups.push(...period(base,ordered,dates,sessions.slice(i+1,i+6),audit.actions,audit.expand));
      if(audit?.calibration)recordCalibration(audit.calibration,base.date,ordered,dates,sessions.slice(i+1,i+6),audit.combined);
      if(!audit?.onlyDiagnostics)periods.push(cohort(base.date,base.regime,ordered.map(o=>({
        prices:o.x.prices, atr:riskLevels(o.bars)?.atr ?? 0, liquid:liquid(o.bars,dates),
      })),sessions.slice(i+1,i+6).map(b=>day(b.time))));
    }
    if(audit?.onlyDiagnostics)continue;
    const entry = sessions[i+1];
    // Freeze all orderings before looking up any fill. Ties retain baseline order.
    const lists = rules.map((_,k) => [...ordered].sort((a,b) =>
      (b.tech + b.bonus[k]) - (a.tech + a.bonus[k])));
    function fill(list: typeof ordered, size: number, exit: Candle) {
      let sum = 0, wins = 0, fills = 0;
      for (const { x } of list.slice(0,size)) {
        const a = x.prices.get(day(entry.time)), b = x.prices.get(day(exit.time));
        if (!a || !b || !(a.volume > 0 && b.volume > 0 && a.open > 0 && b.close > 0)) continue;
        const net = 100 * (b.close * 0.9975 / (a.open * 1.0015) - 1);
        sum += net;
        wins += Number(net > 0);
        fills++;
      }
      return fills === size ? {sum,wins} : null;
    }
    for (const trial of trials) {
      const exit = sessions[i+trial.h];
      if (!exit || ordered.length < 5) continue;
      const buckets = i >= split ? trial.test : i + trial.h < split ? trial.train : null;
      if (!buckets) continue; // Purge exits crossing the training boundary.
      const results = lists.map(list => fill(list,5,exit));
      // Compare rules on identical dates, without substituting missing members.
      if (results.some(x=>!x)) { buckets.forEach(b=>b.skipped++); continue; }
      buckets.forEach((b,k) => { b.count++; b.sum += results[k]!.sum / 5; });
    }
    for (const s of stats) {
      const exit = sessions[i+s.h];
      if (!exit || ordered.length < s.size) continue;
      const result = fill(ordered,s.size,exit);
      if (!result) { s.skipped++; continue; }
      const {sum,wins} = result;
      s.total += sum / s.size;
      s.wins += wins;
      s.benchmark += 100 * (exit.close / entry.open - 1);
      s.count++;
    }
  }
  const lab = trials.map(({h,train,test}) => {
    const best = train.reduce((k,b,j) => b.sum > train[k].sum ? j : k, 0);
    const eligible = train[0].count >= 20 && universe.length > 5;
    return { h, rule:eligible ? rules[best] : null, trained:train[0].count,
      training:eligible ? average(train[best]) : null, tested:test[0].count,
      baseline:average(test[0]), net:eligible ? average(test[best]) : null,
      skipped:train[0].skipped + test[0].skipped };
  });
  return { stats, experiment:{ forward:walk(periods), start:sessions[split] ? day(sessions[split].time) : null, lab } };
}