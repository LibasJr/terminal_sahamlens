import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze } from "./engine.ts";

function candles(price = 110, volume = 150, hour = 9) {
  const bars = Array.from({ length: 21 }, (_, i) => ({
    time: hour * 3600 + i * 60,
    open: 100,
    high: 105,
    low: 98,
    close: 100,
    volume: 100,
  }));
  Object.assign(bars[20], { close: price, high: Math.max(price, 105), volume });
  return bars;
}

test("Opening range takes priority on a confirmed crossing", () => {
  const result = analyze("TEST", candles());
  assert.equal(result.setup, "ORB");
  assert.equal(result.cancel, 105);
  assert.equal(analyze("TEST", candles(105)).setup, "VWAP Reclaim");
});
test("Breakout requires a strict close above the preceding highs", () => {
  assert.equal(analyze("TEST", candles(110, 150, 11)).setup, "Breakout");
  assert.notEqual(analyze("TEST", candles(105, 150, 11)).setup, "Breakout");
});
test("VWAP reclaim compares both closes to their own VWAP", () => {
  assert.equal(analyze("TEST", candles(103, 120)).setup, "VWAP Reclaim");
  assert.equal(analyze("TEST", candles(103, 119)).setup, "Pantau");
});
test("Momentum needs rising price and is distinct from volume alone", () => {
  const bars = candles(104, 150);
  bars[19].close = 102;
  assert.equal(analyze("TEST", bars).setup, "Momentum");
  assert.equal(analyze("TEST", candles(99, 200)).setup, "Volume Spike");
});
test("No trigger on gaps, zero baseline, stale or special-board data", () => {
  const bars = candles();
  for (const block of ["Tertunda", "PPK"])
    assert.equal(analyze("TEST", bars, block).setup, block);
  assert.equal(analyze("TEST", bars.slice(1)).setup, "Data kurang");
  bars[4].time -= 60;
  assert.equal(analyze("TEST", bars).setup, "Data kurang");
  const empty = candles();
  empty.slice(0, 20).forEach((b) => (b.volume = 0));
  assert.equal(analyze("TEST", empty).setup, "Data kurang");
});

import { backtest } from "./engine.ts";
test("Next open, holding period, round-trip cost and no overlapping position", () => {
  const b = candles();
  for (let i = 1; i <= 5; i++)
    b.push({
      ...b[20],
      time: b[20].time + 60 * i,
      open: 100,
      close: 101,
      volume: 800,
    });
  const { trades } = backtest("TEST", b, "Semua", 5, 40);
  assert.equal(trades.length, 1);
  assert.equal(trades[0].entry, 100);
  assert.equal(trades[0].setup, "ORB");
  assert.equal(trades[0].exitTime, b[25].time);
  assert.ok(Math.abs(trades[0].net - 0.6) < 1e-8);
  assert.equal(backtest("TEST", b, "Momentum", 5, 40).trades.length, 0);
});
test("Reject incomplete exits and gaps", () => {
  const b = candles();
  assert.equal(backtest("TEST", b, "Semua", 1, 0).trades.length, 0);
  b.push({ ...b[20], time: b[20].time + 120 });
  assert.equal(backtest("TEST", b, "Semua", 1, 0).gaps, 1);
});
