import { fundamentalScore, combinedScore, type Annual } from "./rating.ts";

export type Version = {
  code: string; period_end: string; published: string; currency: string;
  net_income: number; equity: number; source_url: string; publication_url: string;
};

export function statementsAsOf(versions: Version[], date: string): Annual[] {
  const latest = new Map<string, Version>();
  for (const row of versions) {
    // Date-only evidence cannot establish availability before the same day's close.
    if (row.published >= date || row.period_end > date) continue;
    const old = latest.get(row.period_end);
    if (!old || row.published > old.published) latest.set(row.period_end,row);
  }
  return [...latest.values()].map(row => ({
    end: row.period_end, currency: row.currency,
    NetIncome: row.net_income, StockholdersEquity: row.equity,
  }));
}

export function historicalScore(technical: number, versions: Version[], date: string) {
  try {
    return combinedScore(technical, fundamentalScore(statementsAsOf(versions,date),date).fund);
  } catch {
    return null;
  }
}
