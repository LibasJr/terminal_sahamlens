import type { Candle } from "./engine.ts";
import { day } from "./rating.ts";

// Prices in IDR, volume in shares. No notional inferred from future bars.
export function liquid(bars: Candle[], dates: string[]) {
  const recent = bars.slice(-20);
  return recent.length === 20 && recent.every((b,i) => day(b.time) === dates[i] && b.volume > 0) &&
    recent.reduce((s,b) => s + b.close*b.volume,0) / 20 >= 1_000_000_000;
}

export const tradeCosts = { buyFee: 0.0015, sellFee: 0.0025, slippage: 0.001 };

export function netTradeReturn(entry: number, exit: number, costs = tradeCosts) {
  return 100 * (netSale(exit, costs) / buyCost(entry, costs) - 1);
}

export function buyCost(price: number, costs = tradeCosts) {
  return price * (1 + costs.slippage) * (1 + costs.buyFee);
}

export function netSale(price: number, costs = tradeCosts) {
  return price * (1 - costs.slippage) * (1 - costs.sellFee);
}

export function validTradeBar(bar: Candle | undefined): bar is Candle {
  return !!bar && bar.volume > 0 && bar.low > 0 &&
    bar.low <= Math.min(bar.open, bar.close) && bar.high >= Math.max(bar.open, bar.close) &&
    Number.isFinite(bar.high);
}

export function exitTrade(path: (Candle | undefined)[], atr: number, stopATR: number, horizon=5, costs=tradeCosts) {
  const entry = path[0]?.open;
  if (!entry || !(entry > 0) || !(atr > 0) || !Number.isFinite(atr)) return null;
  const stop = entry - stopATR*atr, target = entry + stopATR*2*atr;
  const close = (price: number, reason: string, time: number) => ({reason,price,time,
    net:netTradeReturn(entry,price,costs)});
  for (const [i,b] of path.entries()) {
    if (!validTradeBar(b)) return null;
    if (stopATR) {
      if (b.open <= stop) return close(b.open,"stop",b.time);
      if (b.open >= target) return close(target,"target",b.time);
      if (b.low <= stop) return close(stop,"stop",b.time); // conservative if both touched
      if (b.high >= target) return close(target,"target",b.time);
    }
    if (i === horizon-1) return close(b.close,"time",b.time);
  }
  return null;
}

type Pick = {prices: Map<string,Candle>; atr:number; liquid:boolean};
export function cohort(date:string, regime:string, picks:Pick[], next:string[]) {
  const eligible = picks.filter(p=>p.liquid && p.atr>0 && Number.isFinite(p.atr));
  const selected = eligible.slice(0,5);
  const returns = [0,1,2].map(mult => {
    const trades = selected.map(p=>exitTrade(next.map(d=>p.prices.get(d)),p.atr,mult));
    return trades.length === 5 && trades.every(t=>t!==null)
      ? trades.reduce((s,t)=>s+t!.net,0)/5 : null;
  });
  return {date, regime, returns, eligible:eligible.length};
}

type Period = ReturnType<typeof cohort>;
export function metrics(values:(number|null)[]) {
  let equity=1, peak=1, drawdown=0, gain=0, loss=0, wins=0, count=0;
  for (const x of values) {
    if (x===null) continue; // explicit cash period
    count++;
    if(x>0){ gain+=x; wins++; } else loss-=x;
    equity *= 1+x/100;
    peak=Math.max(peak,equity);
    drawdown=Math.min(drawdown,100*(equity/peak-1));
  }
  return {count, win:count?100*wins/count:null, expectancy:count?(gain-loss)/count:null,
    factor:loss?gain/loss:null, drawdown:count?drawdown:null, total:count?100*(equity-1):null};
}

export function walk(periods:Period[]) {
  const labels=["Tetap H+5","ATR 1:2","ATR 2:4","Adaptif","Adaptif + IHSG"];
  const ledger=labels.map((): (number|null)[]=>[]);
  const valid=(p:Period)=>p.returns.every(x=>x!==null);
  const folds=[];
  const usedPeriods:{date:string; regime:string; adaptive:number}[]=[];
  let missing=0, filtered=0, idle=0, untrained=0;
  for(let i=8;i<periods.length;i+=3){
    const train=periods.slice(i-8,i).filter(valid), test=periods.slice(i,i+3);
    // Compare only the two exit distances. Ties choose the wider stop.
    const k=train.reduce((s,p)=>s+p.returns[1]!-p.returns[2]!,0)>0?1:2;
    const ready=train.length>=6;
    let used=0;
    for(const p of test){
      if(!ready){untrained++;continue;}
      if(p.eligible<5){filtered++;continue;}
      if(!valid(p)){missing++;continue;}
      used++;
      usedPeriods.push({date:p.date, regime:p.regime, adaptive:p.returns[k]!});
      for(let j=0;j<3;j++) ledger[j].push(p.returns[j]);
      ledger[3].push(p.returns[k]);
      // Half exposure sideways, full exposure bullish, otherwise cash.
      const exposure=p.regime==="Bullish"?1:p.regime==="Sideways"?0.5:0;
      if(!exposure)idle++;
      ledger[4].push(exposure?exposure*p.returns[k]!:null);
    }
    folds.push({start:test[0].date, rule:ready?labels[k]:"Latih kurang",train:train.length,used});
  }
  return {usedPeriods, folds, missing, filtered, idle, untrained,
    results:labels.map((label,j)=>({label,...metrics(ledger[j])}))};
}
