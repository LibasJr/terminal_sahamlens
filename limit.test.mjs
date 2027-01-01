import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregate, bucket, cleanMarket, validSeries } from "./frames.ts";
import { sizeOrder, execute, floorTick } from "./limit.ts";
const bar = {
  open: 1000,
  close: 1000,
  high: 1050,
  low: 950,
  atr: 40,
  volume: 100,
  time: Date.UTC(2026, 0, 30) / 1000,
};
const run = (path) => execute(bar, path, 0.5, 1, 1e7, 0.5);
test("limit requires trading below the bid during H+1", () => {
  const x = run([{ ...bar, low: 980 }]);
  assert.deepEqual(x.marks, []);
  assert.equal(x.limit, 980);
});
test("size respects risk, fees, round lots and concentration", () => {
  assert.equal(sizeOrder(10000000, 0.5, 980, 940), 10);
  assert.equal(sizeOrder(10000000, 5, 980, 940), 20);
  assert.equal(sizeOrder(100000, 0.5, 980, 940), 0);
  assert.equal(sizeOrder(100000, 0.5, 980, 980), 0);
  assert.deepEqual(
    [199, 203, 503, 2009, 5011].map(floorTick),
    [199, 202, 500, 2000, 5000],
  );
});
test("today's close only lifts tomorrow's stop, gap uses open", () => {
  const x = run([bar, { ...bar, open: 930, low: 900 }]);
  assert.equal(x.reason, "Gap");
  assert.equal(x.marks.length, 2);
  assert.ok(
    Math.abs(
      x.marks[1] - (930 * 0.9975 * 0.999 - 980 * 1.0015 * 1.001) * 1000,
    ) < 1e-6,
  );
});
test("opening improvement, trailing stop never loosens", () => {
  const x = run([
    { ...bar, open: 970 },
    { ...bar, low: 970, atr: 100 },
    { ...bar, low: 955 },
  ]);
  assert.equal(x.reason, "Stop");
  assert.ok(
    Math.abs(
      x.marks[2] - (960 * 0.9975 * 0.999 - 970 * 1.0015 * 1.001) * 1000,
    ) < 1e-6,
  );
});
test("calendar weeks start Monday, monthly boundaries and OHLCV", () => {
  const b = { ...bar, time: bar.time + 3 * 86400 };
  assert.equal(aggregate([bar, b], 10080).length, 2);
  assert.equal(aggregate([bar, b], 43200).length, 2);
  assert.equal(bucket(b.time, 43200), Date.UTC(2026, 1, 1) / 1000);
  for (const n of [5, 15, 30, 60]) {
    const x = {
      ...bar,
      time: bar.time + 60,
      high: 1200,
      low: 920,
      close: 1010,
    };
    const a = aggregate([bar, x], n);
    assert.deepEqual(a, [
      { ...bar, high: 1200, low: 920, close: 1010, volume: 200 },
    ]);
    assert.equal(bar.volume, 100);
  }
  assert.deepEqual(aggregate([], 60), []);
});
test("bad quotes are dropped without replacement", () => {
  const d = {
    stocks: {
      AAAA: [bar],
      BBBB: [bar, bar],
      CCCC: [],
      DDDD: [{ ...bar, low: NaN }],
    },
    index: [{ ...bar, volume: -1 }],
    daily: { EEEE: { time: 1, price: 0 } },
  };
  cleanMarket(d);
  assert.deepEqual(Object.keys(d.stocks), ["AAAA"]);
  assert.deepEqual(d.index, []);
  assert.deepEqual(d.daily, {});
  assert.equal(validSeries([{ ...bar, high: 500 }]), false);
});
