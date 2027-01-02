import test from "node:test";
import assert from "node:assert/strict";
import { compareExits, exitValidation } from "./exitValidation.ts";
import { ATR_LIMIT, entryFilter } from "./entryFilter.ts";
import { day } from "./rating.ts";
import { sessionOutcome } from "./sessionPlan.ts";

const bar = (i, open, high, low, close) => ({ time: Date.UTC(2026, 11, i) / 1000, open, high, low, close, volume: 1000 });
const path = [
  bar(1, 100, 112, 96, 110), bar(2, 101, 115, 97, 105),
  bar(3, 106, 110, 101, 108), bar(4, 108, 109, 104, 104), bar(5, 104, 111, 100, 109),
];
const atrs = [5, 5, 5, 5];

test("filter caps ATR relative to signal close and only uses timely corporate action evidence", () => {
  const session = 1800000000;
  const entry = session + 86400;
  const filing = { date: entry, knownAt: entry + 3600, kind: "rights" };
  assert.equal(entryFilter(session, entry, 100, ATR_LIMIT, session - 4).highAtr, false);
  assert.equal(entryFilter(session, entry, 100, ATR_LIMIT + 0.01, session - 4).highAtr, true);
  assert.equal(entryFilter(session, entry, 100, 4, session - 4, [filing]).action, filing);
  assert.equal(entryFilter(session, entry, 100, 4, session - 4,
    [{ ...filing, knownAt: entry + 7200 }]).action, undefined);
  assert.equal(entryFilter(session, entry, 100, 4, session - 4,
    [{ ...filing, knownAt: undefined }]).action, undefined);
  assert.equal(entryFilter(session, entry, 100, 4, session - 4,
    [{ ...filing, date: session - 5 }]).action, undefined);
});

test("every exit compares the same entry and includes fees and slippage", () => {
  const results = compareExits(path, 5, atrs, { buyFee: 0.005, sellFee: 0.004, slippage: 0.002 });
  assert.deepEqual(results.slice(0, 3).map(r => r.price), [110, 108, 109]);
  assert.deepEqual(results.slice(0, 3).map(r => r.time), [path[0].time, path[2].time, path[4].time]);
  const expected = 100 * (110 * 0.998 * 0.996 / (100 * 1.002 * 1.005) - 1);
  assert.ok(Math.abs(results[0].net - expected) < 1e-10);
  assert.equal(results[3].reason, "target");
  assert.equal(results[3].price, 110);
});

test("a trailing stop raised at the close is first active at the next open", () => {
  const results = compareExits(path, 5, atrs);
  assert.equal(results[5].reason, "stop");
  assert.equal(results[5].time, path[1].time);
  assert.equal(results[5].price, 101);
});

test("a static stop takes priority when both levels are touched after the open", () => {
  const results = compareExits([{ ...path[0], low: 89 }, ...path.slice(1)], 5, atrs);
  assert.equal(results[3].reason, "stop");
  assert.equal(results[3].price, 95);
});

test("a static stop fills at the opening price on a gap below the trigger", () => {
  const results = compareExits([bar(1, 100, 102, 99, 101), bar(2, 92, 97, 90, 96), ...path.slice(2)], 5, atrs);
  assert.equal(results[3].reason, "stop");
  assert.equal(results[3].price, 92);
  assert.equal(results[3].time, path[1].time);
});

test("a missing candle or unusable ATR excludes the position from every comparison", () => {
  assert.equal(compareExits([...path.slice(0, 4), undefined], 5, atrs), null);
  assert.equal(compareExits(path, 5, [5, 5, 0, 5]), null);
});

test("journal validation matches frozen prices and excludes splits within the same five sessions", () => {
  const bars = Array.from({ length: 30 }, (_, i) => bar(i + 1, 100, 104, 96, 100));
  const encoded = bars.map(b => [b.time, b.open, b.high, b.low, b.close, b.volume]);
  const index = { index: encoded, series: { AAAA: encoded }, boards: { AAAA: "Utama" }, master: 1 };
  const future = bars.slice(25);
  const costs = { buyFee: 0.0015, sellFee: 0.0025, slippage: 0.001 };
  const date = day(bars[24].time);
  const plan = { rule: "Mean reversion + filter", costs, picks: [{ code: "AAAA", price: 100, atr: 8 }] };
  const settled = Object.fromEntries([1, 3, 5].map(h => [h, {
    ...sessionOutcome(future.slice(0, h), 8, costs, 100, 100),
    entry_day: day(future[0].time), exit_day: day(future[h - 1].time),
  }]));
  const run = (actions, outcomes) => exitValidation(
    { ...index, actions }, { plans: [{ date, plan, outcomes: { AAAA: outcomes } }] },
  ).samples.find(g => g.source === "journal");
  const matched = run({ AAAA: [] }, settled);
  assert.equal(matched.count, 1);
  assert.equal(matched.details[0].entryDate, day(future[0].time));
  assert.equal(matched.metrics[2].mean, settled[5].net);
  assert.equal(run({}, settled).unaudited, 1);
  const split = run({ AAAA: [[future[4].time, "splits", 2]] }, settled);
  assert.equal(split.splits, 1);
  assert.equal(split.count, 0);
  const changed = run({}, { ...settled, 5: { ...settled[5], exit: 50 } });
  assert.equal(changed.skipped, 1);
  assert.equal(changed.count, 0);
});
