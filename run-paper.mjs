import { advance, initial } from "./paper.ts";
import { readFileSync } from "node:fs";
const { snapshot: s, state } = JSON.parse(readFileSync(0, "utf8"));
const convert = (rows) =>
  rows.map(([time, open, high, low, close, volume]) => ({
    time,
    open,
    high,
    low,
    close,
    volume,
  }));
const index = convert(s.index),
  dates = new Set(index.map((x) => x.time));
const inputs = Object.entries(s.series).map(([code, rows]) => ({
  code,
  board: s.boards[code],
  daily: convert(rows).filter((b) => dates.has(b.time)),
}));
process.stdout.write(
  JSON.stringify(advance(state ?? initial(), index, inputs)),
);
